"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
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
  target_warehouse: string;
  total_qty: number;
  total_amount: number;
  line_count: number;
  status: InventoryDocument["status"];
  reference_note: string | null;
};
type StockBalance = Database["public"]["Views"]["v_stock_balance"]["Row"];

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

export function InventoryDocumentsView() {
  const { configured, hasPermission, profile, isAdmin } = useAuth();
  const [rows, setRows] = useState<InventoryDocTableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [workingId, setWorkingId] = useState<string | null>(null);
  const canApprove = hasPermission("inventory.approve");
  const canCancel = hasPermission("inventory.delete");
  const canExport = hasPermission("inventory.export");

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
            target_warehouse: targetWarehouse
              ? `${targetWarehouse.code} — ${targetWarehouse.name}`
              : "",
            total_qty: totals?.qty ?? 0,
            total_amount: totals?.amount ?? 0,
            line_count: totals?.count ?? 0,
            status: document.status,
            reference_note: document.reference_note,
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
      { accessorKey: "warehouse", header: "Kho" },
      { accessorKey: "target_warehouse", header: "Kho đích" },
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
          return (
            <div className="flex items-center gap-1">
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
          data={rows}
          columns={columns}
          exportFileName="chung-tu-kho"
          canExport={canExport}
          toolbarExtra={
            <button
              type="button"
              onClick={() => void loadRows()}
              disabled={loading || !configured}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Tải lại
            </button>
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

  const columns = useMemo<ColumnDef<StockBalance, unknown>[]>(
    () => [
      { accessorKey: "warehouse_code", header: "Mã kho" },
      { accessorKey: "warehouse_name", header: "Tên kho" },
      { accessorKey: "item_code", header: "Mã hàng" },
      { accessorKey: "item_name", header: "Tên hàng hóa" },
      { accessorKey: "unit", header: "ĐVT" },
      { accessorKey: "lot_no", header: "Số lô" },
      {
        accessorKey: "qty_on_hand",
        header: "Tồn kho",
        cell: ({ getValue }) => (
          <span className="block text-right font-medium tabular-nums text-indigo-700">
            {formatQty(Number(getValue() ?? 0))}
          </span>
        ),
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
      <div className="min-h-0 min-w-0 flex-1">
        <ErpDataTable
          title="3.3 Tồn kho tức thời (Ledger)"
          subtitle="Đọc từ v_stock_balance, tổng hợp stock_ledger; sổ cái chỉ được ghi qua RPC duyệt/hủy."
          data={rows}
          columns={columns}
          exportFileName="ton-kho-tuc-thoi"
          canExport={canExport}
          toolbarExtra={
            <button
              type="button"
              onClick={() => void loadRows()}
              disabled={loading || !configured}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Tải lại
            </button>
          }
        />
      </div>
    </div>
  );
}
