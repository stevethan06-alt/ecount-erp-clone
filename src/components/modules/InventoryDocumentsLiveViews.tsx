"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  getWarehouseGroup,
  WarehouseGroupBadge,
  WAREHOUSE_GROUP_FILTERS,
  type WarehouseGroupFilter,
} from "@/components/modules/WarehouseClassification";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatCurrency, formatQty } from "@/lib/format";
import type { Database } from "@/types/database.types";

type InventoryDocument = Database["public"]["Tables"]["inventory_documents"]["Row"];
type InventoryLine = Database["public"]["Tables"]["inventory_document_lines"]["Row"];
type Warehouse = Pick<
  Database["public"]["Tables"]["warehouses"]["Row"],
  "id" | "code" | "name"
>;
type InventoryDocTableRow = {
  id: string;
  doc_no: string;
  doc_date: string;
  doc_type: string;
  warehouse: string;
  warehouseCode: string | null;
  target_warehouse: string;
  targetWarehouseCode: string | null;
  total_qty: number;
  total_amount: number;
  line_count: number;
  status: InventoryDocument["status"];
  reference_note: string | null;
  transferLines: {
    item_id: string;
    qty: number;
    unit_cost: number;
    lot_no: string | null;
    note: string | null;
  }[];
};
type StockBalance = Database["public"]["Views"]["v_stock_balance"]["Row"];

export type InventoryTransferStepPrefill = {
  sourceCode: string;
  targetCode: string;
  referenceNote: string;
  lines: InventoryDocTableRow["transferLines"];
};

function errorText(error: unknown, fallback: string) {
  if (error instanceof Error) return `${fallback}: ${error.message}`;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return `${fallback}: ${error.message}`;
  }
  return fallback;
}

function Notice({ error, children }: { error?: boolean; children: React.ReactNode }) {
  return (
    <div
      role={error ? "alert" : "status"}
      className={`rounded-md border px-3 py-2 text-xs ${
        error
          ? "border-rose-200 bg-rose-50 text-rose-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {children}
    </div>
  );
}

const DOC_TYPE_LABELS: Record<string, string> = {
  IN: "Nhập kho",
  OUT: "Xuất kho",
  TRANSFER: "Chuyển kho",
  ADJUST: "Điều chỉnh tăng",
  PROD_ISSUE: "Xuất sản xuất",
  PROD_RECEIPT: "Nhập sản xuất",
};

export function InventoryDocumentsView({
  onCreateTransferStep,
}: {
  onCreateTransferStep?: (prefill: InventoryTransferStepPrefill) => void;
}) {
  const { configured, hasPermission, profile, isAdmin } = useAuth();
  const [rows, setRows] = useState<InventoryDocTableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [warehouseGroupFilter, setWarehouseGroupFilter] =
    useState<WarehouseGroupFilter>("ALL");
  const canApprove = hasPermission("inventory.approve");
  const canCancel = hasPermission("inventory.delete");
  const canCreate = hasPermission("inventory.create");
  const canExport = hasPermission("inventory.export");
  const visibleRows = useMemo(
    () =>
      warehouseGroupFilter === "ALL"
        ? rows
        : rows.filter(
            (row) =>
              (row.warehouseCode &&
                getWarehouseGroup(row.warehouseCode) === warehouseGroupFilter) ||
              (row.targetWarehouseCode &&
                getWarehouseGroup(row.targetWarehouseCode) === warehouseGroupFilter)
          ),
    [rows, warehouseGroupFilter]
  );

  const loadRows = useCallback(async () => {
    if (!configured) {
      setRows([]);
      setNotice({
        type: "err",
        text: "Supabase chưa được cấu hình; không thể tải phiếu kho.",
      });
      setLoading(false);
      return false;
    }
    if (!profile?.branchId && !isAdmin) {
      setRows([]);
      setNotice({
        type: "err",
        text: "Tài khoản chưa được gán chi nhánh nên không thể tải phiếu kho.",
      });
      setLoading(false);
      return false;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      let documentQuery = supabase
        .from("inventory_documents")
        .select("*")
        .order("doc_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (profile?.branchId) {
        documentQuery = documentQuery.eq("branch_id", profile.branchId);
      }
      const { data: documents, error: documentError } = await documentQuery;
      if (documentError) throw documentError;

      const documentIds = (documents ?? []).map((document) => document.id);
      let lines: InventoryLine[] = [];
      if (documentIds.length > 0) {
        const { data, error } = await supabase
          .from("inventory_document_lines")
          .select("*")
          .in("document_id", documentIds)
          .order("line_no");
        if (error) throw error;
        lines = data ?? [];
      }

      const { data: warehouseData, error: warehouseError } = await supabase
        .from("warehouses")
        .select("id, code, name");
      if (warehouseError) throw warehouseError;
      const warehouseById = new Map<string, Warehouse>(
        (warehouseData ?? []).map((warehouse) => [warehouse.id, warehouse])
      );
      const totalsByDocument = new Map<
        string,
        { qty: number; amount: number; count: number }
      >();
      const linesByDocument = new Map<string, InventoryLine[]>();
      for (const line of lines) {
        const total = totalsByDocument.get(line.document_id) ?? {
          qty: 0,
          amount: 0,
          count: 0,
        };
        total.qty += Math.abs(line.qty);
        total.amount += Math.abs(line.qty * line.unit_cost);
        total.count += 1;
        totalsByDocument.set(line.document_id, total);
        const documentLines = linesByDocument.get(line.document_id) ?? [];
        documentLines.push(line);
        linesByDocument.set(line.document_id, documentLines);
      }

      setRows(
        (documents ?? []).map((document) => {
          const totals = totalsByDocument.get(document.id);
          const warehouse = warehouseById.get(document.warehouse_id);
          const targetWarehouse = document.to_warehouse_id
            ? warehouseById.get(document.to_warehouse_id)
            : null;
          return {
            id: document.id,
            doc_no: document.doc_no,
            doc_date: document.doc_date,
            doc_type: document.doc_type,
            warehouse: warehouse
              ? `${warehouse.code} — ${warehouse.name}`
              : document.warehouse_id,
            warehouseCode: warehouse?.code ?? null,
            target_warehouse: targetWarehouse
              ? `${targetWarehouse.code} — ${targetWarehouse.name}`
              : "",
            targetWarehouseCode: targetWarehouse?.code ?? null,
            total_qty: totals?.qty ?? 0,
            total_amount: totals?.amount ?? 0,
            line_count: totals?.count ?? 0,
            status: document.status,
            reference_note: document.reference_note,
            transferLines: (linesByDocument.get(document.id) ?? []).map((line) => ({
              item_id: line.item_id,
              qty: line.qty,
              unit_cost: line.unit_cost,
              lot_no: line.lot_no,
              note: line.note,
            })),
          };
        })
      );
      setNotice((current) => (current?.type === "err" ? null : current));
      return true;
    } catch (error) {
      setRows([]);
      setNotice({
        type: "err",
        text: errorText(error, "Không tải được danh sách phiếu kho"),
      });
      return false;
    } finally {
      setLoading(false);
    }
  }, [configured, isAdmin, profile?.branchId]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const handleApprove = useCallback(
    async (row: InventoryDocTableRow) => {
      if (!canApprove) return;
      setWorkingId(row.id);
      setNotice(null);
      try {
        const { error } = await createSupabaseBrowserClient().rpc(
          "approve_inventory_document",
          { p_document_id: row.id }
        );
        if (error) throw error;
        if (await loadRows()) {
          setNotice({ type: "ok", text: `Đã duyệt phiếu ${row.doc_no}.` });
        }
      } catch (error) {
        setNotice({
          type: "err",
          text: errorText(error, `Không duyệt được phiếu ${row.doc_no}`),
        });
      } finally {
        setWorkingId(null);
      }
    },
    [canApprove, loadRows]
  );

  const handleCancel = useCallback(
    async (row: InventoryDocTableRow) => {
      if (!canCancel) return;
      setWorkingId(row.id);
      setNotice(null);
      try {
        const { error } = await createSupabaseBrowserClient().rpc(
          "cancel_inventory_document",
          { p_document_id: row.id, p_reason: "Hủy từ danh sách phiếu kho" }
        );
        if (error) throw error;
        if (await loadRows()) {
          setNotice({ type: "ok", text: `Đã hủy phiếu ${row.doc_no}.` });
        }
      } catch (error) {
        setNotice({
          type: "err",
          text: errorText(error, `Không hủy được phiếu ${row.doc_no}`),
        });
      } finally {
        setWorkingId(null);
      }
    },
    [canCancel, loadRows]
  );

  const columns = useMemo<ColumnDef<InventoryDocTableRow, unknown>[]>(
    () => [
      { accessorKey: "doc_no", header: "Số phiếu" },
      {
        accessorKey: "doc_date",
        header: "Ngày",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{String(getValue() ?? "")}</span>
        ),
      },
      {
        accessorKey: "doc_type",
        header: "Loại phiếu",
        cell: ({ getValue }) =>
          DOC_TYPE_LABELS[String(getValue())] ?? String(getValue()),
      },
      {
        accessorKey: "warehouse",
        header: "Kho nguồn",
        cell: ({ row, getValue }) => (
          <div className="flex items-center gap-1.5">
            {row.original.warehouseCode && (
              <WarehouseGroupBadge code={row.original.warehouseCode} />
            )}
            <span>{String(getValue() ?? "—")}</span>
          </div>
        ),
      },
      {
        accessorKey: "target_warehouse",
        header: "Kho đích",
        cell: ({ row, getValue }) =>
          row.original.target_warehouse ? (
            <div className="flex items-center gap-1.5">
              {row.original.targetWarehouseCode && (
                <WarehouseGroupBadge code={row.original.targetWarehouseCode} />
              )}
              <span>{String(getValue())}</span>
            </div>
          ) : (
            "—"
          ),
      },
      {
        accessorKey: "line_count",
        header: "Số dòng",
        cell: ({ getValue }) => (
          <span className="block text-right tabular-nums">{Number(getValue() ?? 0)}</span>
        ),
      },
      {
        accessorKey: "total_qty",
        header: "Tổng SL",
        cell: ({ getValue }) => (
          <span className="block text-right tabular-nums">
            {formatQty(Number(getValue() ?? 0))}
          </span>
        ),
      },
      {
        accessorKey: "total_amount",
        header: "Giá trị",
        cell: ({ getValue }) => (
          <span className="block text-right tabular-nums">
            {formatCurrency(Number(getValue() ?? 0))}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Trạng thái",
        cell: ({ getValue }) => <StatusBadge status={String(getValue())} />,
      },
      { accessorKey: "reference_note", header: "Ghi chú" },
      {
        id: "actions",
        header: "Thao tác",
        enableGlobalFilter: false,
        enableSorting: false,
        cell: ({ row }) => {
          const document = row.original;
          const working = workingId === document.id;
          const intermediateCode = document.targetWarehouseCode;
          const nextStepTargets =
            document.doc_type === "TRANSFER" &&
            document.status === "APPROVED" &&
            intermediateCode === "K-TC-DA"
              ? ["K-DA"]
              : document.doc_type === "TRANSFER" &&
                  document.status === "APPROVED" &&
                  intermediateCode === "K-TC-SX"
                ? ["K-BTP", "K-TP"]
                : [];
          return (
            <div className="flex items-center gap-1">
              {canCreate &&
                onCreateTransferStep &&
                intermediateCode &&
                nextStepTargets.map((targetCode) => (
                  <button
                    key={targetCode}
                    type="button"
                    disabled={working}
                    onClick={() =>
                      onCreateTransferStep({
                        sourceCode: intermediateCode,
                        targetCode,
                        referenceNote: document.doc_no,
                        lines: document.transferLines,
                      })
                    }
                    className="inline-flex h-7 items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 text-[10px] font-semibold text-amber-900 disabled:opacity-50"
                    title={`Tạo phiếu DRAFT bước 2 từ ${document.targetWarehouseCode} đến ${targetCode}`}
                  >
                    Lập bước 2 → {targetCode}
                  </button>
                ))}
              {canApprove && document.status === "DRAFT" && (
                <button
                  type="button"
                  disabled={working}
                  onClick={() => void handleApprove(document)}
                  className="inline-flex h-7 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-medium text-emerald-800 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {working ? "Đang xử lý..." : "Duyệt"}
                </button>
              )}
              {canCancel && document.status !== "CANCELLED" && (
                <button
                  type="button"
                  disabled={working}
                  onClick={() => void handleCancel(document)}
                  className="inline-flex h-7 items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 text-[11px] font-medium text-rose-800 disabled:opacity-50"
                >
                  <XCircle className="h-3 w-3" />
                  Hủy
                </button>
              )}
              {!canApprove && !canCancel && <span className="text-slate-400">—</span>}
            </div>
          );
        },
      },
    ],
    [canApprove, canCancel, handleApprove, handleCancel, workingId]
  );

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2">
      {notice && <Notice error={notice.type === "err"}>{notice.text}</Notice>}
      {!configured && (
        <Notice error>Supabase chưa được cấu hình; danh sách phiếu kho không khả dụng.</Notice>
      )}
      <div className="min-h-0 min-w-0 flex-1">
        <ErpDataTable
          title="3.2 Danh sách chứng từ kho"
          subtitle="Dữ liệu từ inventory_documents và inventory_document_lines; duyệt/hủy qua RPC có ghi sổ cái giao dịch."
          data={visibleRows}
          columns={columns}
          exportFileName="chung-tu-kho"
          canExport={canExport}
          toolbarExtra={
            <>
              <select
                aria-label="Lọc chứng từ theo nhóm kho"
                value={warehouseGroupFilter}
                onChange={(event) =>
                  setWarehouseGroupFilter(
                    event.target.value as WarehouseGroupFilter
                  )
                }
                className="h-8 shrink-0 rounded-md border border-slate-200 bg-white px-2 text-xs"
              >
                {WAREHOUSE_GROUP_FILTERS.map((group) => (
                  <option key={group.value} value={group.value}>
                    {group.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadRows()}
                disabled={loading || !configured}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Tải lại
              </button>
            </>
          }
        />
      </div>
    </div>
  );
}

export function StockBalanceLiveView() {
  const { configured, profile, isAdmin, hasPermission } = useAuth();
  const [rows, setRows] = useState<StockBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warehouseGroupFilter, setWarehouseGroupFilter] =
    useState<WarehouseGroupFilter>("ALL");
  const canExport = hasPermission("inventory.export");

  const loadRows = useCallback(async () => {
    if (!configured) {
      setRows([]);
      setErrorMessage("Supabase chưa được cấu hình; không thể tải tồn kho.");
      setLoading(false);
      return;
    }
    if (!profile?.branchId && !isAdmin) {
      setRows([]);
      setErrorMessage("Tài khoản chưa được gán chi nhánh nên không thể tải tồn kho.");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let query = createSupabaseBrowserClient()
        .from("v_stock_balance")
        .select("*")
        .order("warehouse_code")
        .order("item_code");
      if (profile?.branchId) query = query.eq("branch_id", profile.branchId);
      const { data, error } = await query;
      if (error) throw error;
      setRows(data ?? []);
      setErrorMessage(null);
    } catch (error) {
      setRows([]);
      setErrorMessage(errorText(error, "Không tải được tồn kho từ v_stock_balance"));
    } finally {
      setLoading(false);
    }
  }, [configured, isAdmin, profile?.branchId]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const visibleRows = useMemo(
    () =>
      warehouseGroupFilter === "ALL"
        ? rows
        : rows.filter(
            (row) =>
              getWarehouseGroup(row.warehouse_code) === warehouseGroupFilter
          ),
    [rows, warehouseGroupFilter]
  );
  const inTransitRows = visibleRows.filter(
    (row) =>
      getWarehouseGroup(row.warehouse_code) === "TRANSFER" &&
      Number(row.qty_on_hand ?? 0) > 0
  );

  const columns = useMemo<ColumnDef<StockBalance, unknown>[]>(
    () => [
      {
        accessorKey: "warehouse_code",
        header: "Mã kho",
        cell: ({ row, getValue }) => {
          const code = row.original.warehouse_code;
          const isInTransit =
            getWarehouseGroup(code) === "TRANSFER" &&
            Number(row.original.qty_on_hand ?? 0) > 0;
          return (
            <div className="flex items-center gap-1.5">
              <span className="font-mono">{String(getValue() ?? "—")}</span>
              {code && (
                <WarehouseGroupBadge code={code} transitAlert={isInTransit} />
              )}
            </div>
          );
        },
      },
      { accessorKey: "warehouse_name", header: "Tên kho" },
      { accessorKey: "item_code", header: "Mã hàng" },
      { accessorKey: "item_name", header: "Tên hàng hóa" },
      { accessorKey: "unit", header: "ĐVT" },
      { accessorKey: "lot_no", header: "Số lô" },
      {
        accessorKey: "qty_on_hand",
        header: "Tồn kho",
        cell: ({ row, getValue }) => {
          const qty = Number(getValue() ?? 0);
          const isInTransit =
            getWarehouseGroup(row.original.warehouse_code) === "TRANSFER" &&
            qty > 0;
          return (
            <span
              className={`block text-right font-semibold tabular-nums ${
                isInTransit
                  ? "rounded bg-amber-100 px-2 py-1 text-amber-950 ring-1 ring-amber-300"
                  : "text-indigo-700"
              }`}
              title={isInTransit ? "Hàng đang nằm tại kho trung chuyển, chưa xác nhận nhập kho đích." : undefined}
            >
              {formatQty(qty)}
              {isInTransit && (
                <span className="ml-1 text-[9px] font-bold uppercase">Đang trung chuyển</span>
              )}
            </span>
          );
        },
      },
      {
        accessorKey: "avg_unit_cost",
        header: "Đơn giá TB",
        cell: ({ getValue }) => (
          <span className="block text-right tabular-nums">
            {formatCurrency(Number(getValue() ?? 0))}
          </span>
        ),
      },
      {
        accessorKey: "stock_value",
        header: "Giá trị tồn",
        cell: ({ getValue }) => (
          <span className="block text-right font-medium tabular-nums">
            {formatCurrency(Number(getValue() ?? 0))}
          </span>
        ),
      },
      {
        accessorKey: "last_txn_date",
        header: "Giao dịch gần nhất",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{String(getValue() ?? "—")}</span>
        ),
      },
    ],
    []
  );

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2">
      {errorMessage && <Notice error>{errorMessage}</Notice>}
      {!configured && (
        <Notice error>Supabase chưa được cấu hình; tồn kho không khả dụng.</Notice>
      )}
      {inTransitRows.length > 0 && (
        <div
          role="status"
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950"
        >
          Có {inTransitRows.length} dòng hàng tồn dương tại kho trung chuyển; đối chiếu phiếu chuyển và lập bước 2 khi hàng đã đến kho đích.
        </div>
      )}
      <div className="min-h-0 min-w-0 flex-1">
        <ErpDataTable
          title="3.3 Tồn kho tức thời (Ledger)"
          subtitle="Đọc từ v_stock_balance, tổng hợp stock_ledger; sổ cái chỉ được ghi qua RPC duyệt/hủy."
          data={visibleRows}
          columns={columns}
          exportFileName="ton-kho-tuc-thoi"
          canExport={canExport}
          toolbarExtra={
            <>
              <select
                aria-label="Lọc tồn kho theo nhóm kho"
                value={warehouseGroupFilter}
                onChange={(event) =>
                  setWarehouseGroupFilter(
                    event.target.value as WarehouseGroupFilter
                  )
                }
                className="h-8 shrink-0 rounded-md border border-slate-200 bg-white px-2 text-xs"
              >
                {WAREHOUSE_GROUP_FILTERS.map((group) => (
                  <option key={group.value} value={group.value}>
                    {group.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadRows()}
                disabled={loading || !configured}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Tải lại
              </button>
            </>
          }
        />
      </div>
    </div>
  );
}
