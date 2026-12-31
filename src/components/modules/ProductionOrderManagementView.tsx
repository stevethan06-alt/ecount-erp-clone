"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CheckCircle2,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type OrderRow = Database["public"]["Tables"]["production_orders"]["Row"];
type OrderLineRow =
  Database["public"]["Tables"]["production_order_lines"]["Row"];
type BomRow = Database["public"]["Tables"]["boms"]["Row"];
type BomLineRow = Database["public"]["Tables"]["bom_lines"]["Row"];
type ItemRow = Database["public"]["Tables"]["items"]["Row"];
type WarehouseRow = Database["public"]["Tables"]["warehouses"]["Row"];

interface ProductionOrderListRow extends OrderRow {
  finished_item_code: string;
  finished_item_name: string;
  bom_code: string;
  source_warehouse_code: string;
  source_warehouse_name: string;
  target_warehouse_code: string;
  target_warehouse_name: string;
  line_count: number;
}

interface OrderDraftLine {
  key: string;
  bomLineId: string;
  materialItemId: string;
  materialCode: string;
  materialName: string;
  unit: string;
  qtyPerOutput: number;
  scrapRate: number;
  requiredQty: string;
  note: string;
}

const localDate = () => {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
};

function generatedOrderNo() {
  return `LSX-${localDate().replaceAll("-", "")}-${crypto
    .randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
}

function calculatedRequirement(
  qtyPerOutput: number,
  outputQty: number,
  plannedQty: number,
  scrapRate: number
) {
  return String(
    Math.round(
      qtyPerOutput *
        (plannedQty / outputQty) *
        (1 + scrapRate / 100) *
        10_000
    ) / 10_000
  );
}

function fieldClass(disabled: boolean) {
  return `h-8 w-full rounded border border-slate-300 px-2 text-xs focus:border-blue-500 focus:outline-none ${
    disabled ? "bg-slate-100 text-slate-500" : "bg-white"
  }`;
}

export function ProductionOrderManagementView() {
  const { configured, hasPermission, profile } = useAuth();
  const canCreate = configured && hasPermission("inventory.create");
  const canEdit = configured && hasPermission("inventory.edit");
  const canDelete = configured && hasPermission("inventory.delete");
  const canApprove = configured && hasPermission("inventory.approve");
  const canExport = configured && hasPermission("inventory.export");

  const [orders, setOrders] = useState<ProductionOrderListRow[]>([]);
  const [orderLines, setOrderLines] = useState<Record<string, OrderLineRow[]>>(
    {}
  );
  const [boms, setBoms] = useState<BomRow[]>([]);
  const [bomLines, setBomLines] = useState<Record<string, BomLineRow[]>>({});
  const [items, setItems] = useState<ItemRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [orderNo, setOrderNo] = useState("");
  const [bomId, setBomId] = useState("");
  const [finishedItemId, setFinishedItemId] = useState("");
  const [plannedQty, setPlannedQty] = useState("1");
  const [sourceWarehouseId, setSourceWarehouseId] = useState("");
  const [targetWarehouseId, setTargetWarehouseId] = useState("");
  const [orderDate, setOrderDate] = useState(localDate());
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<OrderDraftLine[]>([]);

  const [finishedFilter, setFinishedFilter] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const loadData = useCallback(async () => {
    if (!configured) {
      setLoading(false);
      setNotice({
        type: "err",
        text: "Supabase chưa được cấu hình; lệnh sản xuất không thể tải hoặc lưu.",
      });
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      let ordersQuery = supabase
        .from("production_orders")
        .select("*")
        .order("order_date", { ascending: false })
        .order("order_no");
      if (profile?.branchId) {
        ordersQuery = ordersQuery.eq("branch_id", profile.branchId);
      }

      const [
        orderResult,
        orderLineResult,
        bomResult,
        bomLineResult,
        itemResult,
        warehouseResult,
      ] = await Promise.all([
        ordersQuery,
        supabase
          .from("production_order_lines")
          .select("*")
          .order("line_no"),
        supabase.from("boms").select("*").order("code"),
        supabase.from("bom_lines").select("*").order("line_no"),
        supabase.from("items").select("*").order("code"),
        supabase.from("warehouses").select("*").order("code"),
      ]);
      if (orderResult.error) throw orderResult.error;
      if (orderLineResult.error) throw orderLineResult.error;
      if (bomResult.error) throw bomResult.error;
      if (bomLineResult.error) throw bomLineResult.error;
      if (itemResult.error) throw itemResult.error;
      if (warehouseResult.error) throw warehouseResult.error;

      const itemRows = itemResult.data ?? [];
      const warehouseRows = warehouseResult.data ?? [];
      const itemsById = new Map(itemRows.map((item) => [item.id, item]));
      const warehousesById = new Map(
        warehouseRows.map((warehouse) => [warehouse.id, warehouse])
      );
      const linesByOrder: Record<string, OrderLineRow[]> = {};
      (orderLineResult.data ?? []).forEach((line) => {
        (linesByOrder[line.production_order_id] ??= []).push(line);
      });
      const linesByBom: Record<string, BomLineRow[]> = {};
      (bomLineResult.data ?? []).forEach((line) => {
        (linesByBom[line.bom_id] ??= []).push(line);
      });

      setItems(itemRows);
      setWarehouses(warehouseRows);
      setBoms(bomResult.data ?? []);
      setBomLines(linesByBom);
      setOrderLines(linesByOrder);
      setOrders(
        (orderResult.data ?? []).map((order) => {
          const product = itemsById.get(order.finished_item_id);
          const source = warehousesById.get(order.source_warehouse_id);
          const target = warehousesById.get(order.target_warehouse_id);
          return {
            ...order,
            finished_item_code: product?.code ?? "",
            finished_item_name: product?.name ?? "",
            bom_code: bomResult.data?.find((bom) => bom.id === order.bom_id)?.code ?? "",
            source_warehouse_code: source?.code ?? "",
            source_warehouse_name: source?.name ?? "",
            target_warehouse_code: target?.code ?? "",
            target_warehouse_name: target?.name ?? "",
            line_count: linesByOrder[order.id]?.length ?? 0,
          };
        })
      );
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? error.message
            : "Không thể tải lệnh sản xuất từ Supabase.",
      });
    } finally {
      setLoading(false);
    }
  }, [configured, profile?.branchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setFormOpen(false);
    setReadOnly(false);
    setEditingId(null);
    setOrderNo("");
    setBomId("");
    setFinishedItemId("");
    setPlannedQty("1");
    setSourceWarehouseId("");
    setTargetWarehouseId("");
    setOrderDate(localDate());
    setNote("");
    setLines([]);
  };

  const eligibleFinishedItems = useMemo(
    () =>
      items.filter(
        (item) => item.is_active && item.item_type === "FINISHED"
      ),
    [items]
  );

  const eligibleWarehouses = useMemo(
    () =>
      warehouses.filter(
        (warehouse) =>
          warehouse.is_active &&
          (!profile?.branchId || warehouse.branch_id === profile.branchId)
      ),
    [profile?.branchId, warehouses]
  );

  const makeExplodedLines = (selectedBomId: string, quantity: number) => {
    const selectedBom = boms.find((bom) => bom.id === selectedBomId);
    if (!selectedBom || !Number.isFinite(quantity) || quantity <= 0) return [];
    return (bomLines[selectedBomId] ?? []).map((line) => {
      const material = items.find((item) => item.id === line.material_item_id);
      return {
        key: crypto.randomUUID(),
        bomLineId: line.id,
        materialItemId: line.material_item_id,
        materialCode: material?.code ?? "",
        materialName: material?.name ?? "",
        unit: material?.unit ?? "",
        qtyPerOutput: Number(line.qty_required),
        scrapRate: Number(line.scrap_rate),
        requiredQty: calculatedRequirement(
          Number(line.qty_required),
          Number(selectedBom.output_qty),
          quantity,
          Number(line.scrap_rate)
        ),
        note: line.note ?? "",
      };
    });
  };

  const openNewForm = () => {
    if (!canCreate) return;
    resetForm();
    setOrderNo(generatedOrderNo());
    setBomId("");
    setFormOpen(true);
    setNotice(null);
  };

  const openOrder = (order: ProductionOrderListRow, allowEdit: boolean) => {
    const editable = allowEdit && order.status === "DRAFT" && canEdit;
    setEditingId(order.id);
    setReadOnly(!editable);
    setOrderNo(order.order_no);
    setBomId(order.bom_id);
    setFinishedItemId(order.finished_item_id);
    setPlannedQty(String(order.planned_qty));
    setSourceWarehouseId(order.source_warehouse_id);
    setTargetWarehouseId(order.target_warehouse_id);
    setOrderDate(order.order_date);
    setNote(order.note ?? "");
    setLines(
      (orderLines[order.id] ?? []).map((line) => {
        const material = items.find((item) => item.id === line.material_item_id);
        return {
          key: line.id,
          bomLineId: line.bom_line_id,
          materialItemId: line.material_item_id,
          materialCode: material?.code ?? "",
          materialName: material?.name ?? "",
          unit: material?.unit ?? "",
          qtyPerOutput: Number(line.qty_per_output),
          scrapRate: Number(line.scrap_rate),
          requiredQty: String(line.required_qty),
          note: line.note ?? "",
        };
      })
    );
    setFormOpen(true);
    setNotice(null);
  };

  const chooseBom = (selectedId: string) => {
    const selectedBom = boms.find((bom) => bom.id === selectedId);
    setBomId(selectedId);
    setFinishedItemId(selectedBom?.finished_item_id ?? "");
    setLines(makeExplodedLines(selectedId, Number(plannedQty)));
  };

  const changePlannedQty = (value: string) => {
    setPlannedQty(value);
    setLines(makeExplodedLines(bomId, Number(value)));
  };

  const saveOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (readOnly || (editingId ? !canEdit : !canCreate)) return;
    setNotice(null);

    const quantity = Number(plannedQty);
    const selectedBom = boms.find((bom) => bom.id === bomId);
    const sourceWarehouse = eligibleWarehouses.find(
      (warehouse) => warehouse.id === sourceWarehouseId
    );
    const targetWarehouse = eligibleWarehouses.find(
      (warehouse) => warehouse.id === targetWarehouseId
    );
    if (
      !orderNo.trim() ||
      orderNo.trim().length > 40 ||
      !selectedBom ||
      !selectedBom.is_active ||
      selectedBom.finished_item_id !== finishedItemId ||
      !eligibleFinishedItems.some((item) => item.id === finishedItemId) ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !sourceWarehouse ||
      !targetWarehouse ||
      !orderDate
    ) {
      setNotice({
        type: "err",
        text: "Vui lòng nhập mã lệnh hợp lệ, chọn thành phẩm và BOM ACTIVE tương ứng, số lượng lớn hơn 0, hai kho đang hoạt động và ngày kế hoạch.",
      });
      return;
    }

    const selectedBomLines = bomLines[bomId] ?? [];
    const lineIds = new Set(lines.map((line) => line.bomLineId));
    if (
      lines.length === 0 ||
      lines.length !== selectedBomLines.length ||
      lineIds.size !== lines.length ||
      lines.some((line) => {
        const bomLine = selectedBomLines.find(
          (candidate) => candidate.id === line.bomLineId
        );
        const material = items.find(
          (item) =>
            item.id === line.materialItemId &&
            item.is_active &&
            ["RAW_MATERIAL", "SEMI_FINISHED", "GOODS"].includes(item.item_type)
        );
        return (
          !bomLine ||
          !material ||
          bomLine.material_item_id !== line.materialItemId ||
          Number(bomLine.qty_required) !== line.qtyPerOutput ||
          Number(bomLine.scrap_rate) !== line.scrapRate ||
          !Number.isFinite(line.qtyPerOutput) ||
          line.qtyPerOutput <= 0 ||
          !Number.isFinite(line.scrapRate) ||
          line.scrapRate < 0 ||
          line.scrapRate > 100 ||
          !Number.isFinite(Number(line.requiredQty)) ||
          Number(line.requiredQty) <= 0
        );
      })
    ) {
      setNotice({
        type: "err",
        text: "Danh sách NVL phải khớp BOM đang chọn, dùng vật tư đang hoạt động và có định mức/số lượng lớn hơn 0.",
      });
      return;
    }

    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("save_production_order", {
        p_order_id: editingId,
        p_order_no: orderNo.trim().toUpperCase(),
        p_bom_id: bomId,
        p_finished_item_id: finishedItemId,
        p_source_warehouse_id: sourceWarehouseId,
        p_target_warehouse_id: targetWarehouseId,
        p_planned_qty: quantity,
        p_order_date: orderDate,
        p_note: note.trim() || null,
        p_lines: lines.map((line) => ({
          bom_line_id: line.bomLineId,
          material_item_id: line.materialItemId,
          qty_per_output: line.qtyPerOutput,
          scrap_rate: line.scrapRate,
          required_qty: Number(line.requiredQty),
          note: line.note.trim() || null,
        })),
      });
      if (error) throw error;

      setNotice({
        type: "ok",
        text: `Đã lưu lệnh sản xuất ${orderNo.trim().toUpperCase()} ở trạng thái DRAFT.`,
      });
      resetForm();
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? error.message
            : "Không thể lưu lệnh sản xuất.",
      });
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const approveOrder = async (order: ProductionOrderListRow) => {
    if (!canApprove || order.status !== "DRAFT") return;
    if (
      !window.confirm(
        `Duyệt lệnh ${order.order_no}? Thao tác sẽ xuất NVL và nhập thành phẩm vào stock_ledger.`
      )
    ) {
      return;
    }
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("approve_production_order", {
        p_order_id: order.id,
      });
      if (error) throw error;
      setNotice({
        type: "ok",
        text: `Đã duyệt ${order.order_no}; xuất NVL và nhập thành phẩm đã ghi sổ.`,
      });
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? error.message
            : `Không thể duyệt lệnh ${order.order_no}.`,
      });
    }
  };

  const deleteOrder = async (order: ProductionOrderListRow) => {
    if (!canDelete || order.status !== "DRAFT") return;
    if (!window.confirm(`Xóa lệnh DRAFT ${order.order_no}?`)) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("production_orders")
        .delete()
        .eq("id", order.id)
        .eq("status", "DRAFT")
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error("Không tìm thấy lệnh DRAFT để xóa hoặc bạn không có quyền xóa.");
      }
      setNotice({ type: "ok", text: `Đã xóa lệnh DRAFT ${order.order_no}.` });
      if (editingId === order.id) resetForm();
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? error.message
            : `Không thể xóa lệnh ${order.order_no}.`,
      });
    }
  };

  const cancelOrder = async (order: ProductionOrderListRow) => {
    if (!canDelete || order.status !== "APPROVED") return;
    const reason = window.prompt(`Lý do hủy lệnh ${order.order_no}:`);
    if (reason === null) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("cancel_production_order", {
        p_order_id: order.id,
        p_reason: reason.trim() || "Hủy lệnh sản xuất",
      });
      if (error) throw error;
      setNotice({
        type: "ok",
        text: `Đã hủy ${order.order_no}; sổ kho được ghi bút toán đảo.`,
      });
      if (editingId === order.id) resetForm();
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? error.message
            : `Không thể hủy lệnh ${order.order_no}.`,
      });
    }
  };

  const filteredOrders = useMemo(
    () =>
      orders.filter(
        (order) =>
          (!finishedFilter || order.finished_item_id === finishedFilter) &&
          (!warehouseFilter ||
            order.source_warehouse_id === warehouseFilter ||
            order.target_warehouse_id === warehouseFilter) &&
          (statusFilter === "ALL" || order.status === statusFilter)
      ),
    [finishedFilter, orders, statusFilter, warehouseFilter]
  );

  const columns: ColumnDef<ProductionOrderListRow, unknown>[] = [
      { accessorKey: "order_no", header: "Mã lệnh SX" },
      { accessorKey: "order_date", header: "Ngày kế hoạch" },
      { accessorKey: "finished_item_code", header: "Mã thành phẩm" },
      { accessorKey: "finished_item_name", header: "Tên thành phẩm" },
      { accessorKey: "bom_code", header: "Mã BOM" },
      {
        accessorKey: "planned_qty",
        header: "SL kế hoạch",
        cell: ({ getValue }) => (
          <span className="tabular-nums">
            {Number(getValue()).toLocaleString("vi-VN")}
          </span>
        ),
      },
      { accessorKey: "source_warehouse_code", header: "Kho xuất NVL" },
      { accessorKey: "source_warehouse_name", header: "Tên kho xuất" },
      { accessorKey: "target_warehouse_code", header: "Kho nhập TP" },
      { accessorKey: "target_warehouse_name", header: "Tên kho nhập" },
      {
        accessorKey: "line_count",
        header: "Dòng NVL",
        cell: ({ getValue }) => Number(getValue()),
      },
      {
        accessorKey: "status",
        header: "Trạng thái",
        cell: ({ getValue }) => <StatusBadge status={String(getValue())} />,
      },
      { accessorKey: "note", header: "Ghi chú" },
      {
        id: "actions",
        header: "Thao tác",
        enableGlobalFilter: false,
        enableSorting: false,
        cell: ({ row }) => {
          const order = row.original;
          const isDraft = order.status === "DRAFT";
          return (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => openOrder(order, isDraft)}
                title={
                  isDraft && canEdit
                    ? "Sửa lệnh"
                    : isDraft
                      ? "Cần quyền inventory.edit"
                      : "Xem chi tiết"
                }
                className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 px-1.5 text-[11px] hover:bg-blue-50"
              >
                {isDraft && canEdit ? (
                  <Pencil className="h-3 w-3" />
                ) : (
                  <Eye className="h-3 w-3" />
                )}
                {isDraft && canEdit ? "Sửa" : "Xem"}
              </button>
              <button
                type="button"
                disabled={!isDraft || !canApprove}
                onClick={() => void approveOrder(order)}
                title={
                  !isDraft
                    ? "Chỉ lệnh DRAFT mới được duyệt"
                    : canApprove
                      ? "Duyệt và ghi sổ kho"
                      : "Cần quyền inventory.approve"
                }
                className="inline-flex h-6 items-center gap-1 rounded border border-emerald-300 px-1.5 text-[11px] text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <CheckCircle2 className="h-3 w-3" />
                Duyệt
              </button>
              <button
                type="button"
                disabled={!isDraft || !canDelete}
                onClick={() => void deleteOrder(order)}
                title={
                  !isDraft
                    ? "Chỉ lệnh DRAFT mới được xóa"
                    : canDelete
                      ? "Xóa lệnh DRAFT"
                      : "Cần quyền inventory.delete"
                }
                className="inline-flex h-6 items-center gap-1 rounded border border-rose-200 px-1.5 text-[11px] text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                Xóa
              </button>
              <button
                type="button"
                disabled={order.status !== "APPROVED" || !canDelete}
                onClick={() => void cancelOrder(order)}
                title={
                  order.status !== "APPROVED"
                    ? "Chỉ lệnh APPROVED mới được hủy"
                    : canDelete
                      ? "Hủy và ghi bút toán đảo"
                      : "Cần quyền inventory.delete"
                }
                className="inline-flex h-6 items-center gap-1 rounded border border-amber-300 px-1.5 text-[11px] text-amber-800 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <X className="h-3 w-3" />
                Hủy
              </button>
            </div>
          );
        },
      },
    ];

  const selectedBom = boms.find((bom) => bom.id === bomId);
  const isFormEditable =
    formOpen && !readOnly && (editingId ? canEdit : canCreate);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {notice && (
        <div
          role="status"
          className={`flex items-start justify-between gap-2 rounded border px-3 py-2 text-xs ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Đóng thông báo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2 rounded border border-slate-300 bg-white px-3 py-2">
        <label className="flex min-w-40 flex-col gap-1 text-[11px] font-medium text-slate-600">
          Thành phẩm
          <select
            value={finishedFilter}
            onChange={(event) => setFinishedFilter(event.target.value)}
            className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
          >
            <option value="">Tất cả thành phẩm</option>
            {eligibleFinishedItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} — {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-40 flex-col gap-1 text-[11px] font-medium text-slate-600">
          Kho xuất / nhập
          <select
            value={warehouseFilter}
            onChange={(event) => setWarehouseFilter(event.target.value)}
            className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
          >
            <option value="">Tất cả kho</option>
            {eligibleWarehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.code} — {warehouse.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-32 flex-col gap-1 text-[11px] font-medium text-slate-600">
          Trạng thái
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="DRAFT">DRAFT</option>
            <option value="APPROVED">APPROVED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </label>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadData()}
          className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 px-2 text-xs hover:bg-slate-100 disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới
        </button>
        <button
          type="button"
          disabled={!canCreate}
          title={canCreate ? "Tạo lệnh sản xuất" : "Cần quyền inventory.create"}
          onClick={openNewForm}
          className="ml-auto inline-flex h-7 items-center gap-1 rounded border border-blue-700 bg-blue-700 px-2.5 text-xs font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500"
        >
          <Plus className="h-3.5 w-3.5" />
          Thêm lệnh SX
        </button>
      </div>

      <div className="min-h-0 flex-1">
        {loading ? (
          <div className="flex h-full items-center justify-center rounded border border-slate-300 bg-white text-xs text-slate-500">
            Đang tải lệnh sản xuất...
          </div>
        ) : (
          <ErpDataTable
            title="3.5 Lệnh sản xuất"
            subtitle="DRAFT → APPROVED (xuất NVL + nhập thành phẩm) → CANCELLED (bút toán đảo stock_ledger)"
            data={filteredOrders}
            columns={columns}
            exportFileName="lenh-san-xuat"
            canExport={canExport}
          />
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/40 p-3 sm:p-8">
          <form
            onSubmit={(event) => void saveOrder(event)}
            className="my-auto w-full min-w-0 max-w-6xl rounded-lg border border-slate-200 bg-white shadow-xl"
          >
            <div className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#1e3a5f]">
                  {readOnly
                    ? "Chi tiết lệnh sản xuất"
                    : editingId
                      ? "Sửa lệnh sản xuất"
                      : "Tạo lệnh sản xuất"}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Lượng NVL mặc định = định mức BOM × SL kế hoạch / SL đầu ra × (1 + hao hụt %)
                </p>
                <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide">
                  {(["DRAFT", "APPROVED", "CANCELLED"] as const).map((step, index) => {
                    const formStatus = editingId
                      ? orders.find((order) => order.id === editingId)?.status ?? "DRAFT"
                      : "DRAFT";
                    const currentIndex = formStatus === "DRAFT" ? 0 : formStatus === "APPROVED" ? 1 : 2;
                    return (
                      <React.Fragment key={step}>
                        {index > 0 && <span className={`h-px w-5 ${index <= currentIndex ? "bg-indigo-400" : "bg-slate-200"}`} />}
                        <span className={index === currentIndex ? "text-indigo-700" : index < currentIndex ? "text-slate-500" : "text-slate-300"}>
                          {step}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={resetForm}
                className="rounded p-1 text-slate-500 hover:bg-slate-200"
                aria-label="Đóng form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 p-4 md:grid-cols-4">
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Mã lệnh SX
                <input
                  required
                  maxLength={40}
                  value={orderNo}
                  onChange={(event) => setOrderNo(event.target.value)}
                  disabled={!isFormEditable}
                  className={fieldClass(!isFormEditable)}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Thành phẩm
                <select
                  required
                  value={finishedItemId}
                  onChange={(event) => {
                    setFinishedItemId(event.target.value);
                    setBomId("");
                    setLines([]);
                  }}
                  disabled={!isFormEditable}
                  className={fieldClass(!isFormEditable)}
                >
                  <option value="">Chọn thành phẩm</option>
                  {eligibleFinishedItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {item.name}
                    </option>
                  ))}
                  {finishedItemId &&
                    !eligibleFinishedItems.some(
                      (item) => item.id === finishedItemId
                    ) && (
                      <option value={finishedItemId}>
                        {items.find((item) => item.id === finishedItemId)?.code} —{" "}
                        {items.find((item) => item.id === finishedItemId)?.name} (ngừng hoạt động)
                      </option>
                    )}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 md:col-span-2">
                BOM đã duyệt (ACTIVE)
                <select
                  required
                  value={bomId}
                  onChange={(event) => chooseBom(event.target.value)}
                  disabled={!isFormEditable || !finishedItemId}
                  className={fieldClass(!isFormEditable)}
                >
                  <option value="">
                    {finishedItemId
                      ? "Chọn BOM ACTIVE cho thành phẩm"
                      : "Chọn thành phẩm trước"}
                  </option>
                  {boms
                    .filter(
                      (bom) =>
                        bom.finished_item_id === finishedItemId &&
                        bom.is_active
                    )
                    .map((bom) => {
                      const product = items.find(
                        (item) => item.id === bom.finished_item_id
                      );
                      return (
                        <option key={bom.id} value={bom.id}>
                          {bom.code} — {product?.code} {product?.name} (đầu ra{" "}
                          {Number(bom.output_qty).toLocaleString("vi-VN")})
                        </option>
                      );
                    })}
                  {bomId && !boms.find((bom) => bom.id === bomId)?.is_active && (
                    <option value={bomId}>
                      {boms.find((bom) => bom.id === bomId)?.code} — BOM không còn ACTIVE
                    </option>
                  )}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                SL kế hoạch
                <input
                  type="number"
                  required
                  min="0.0001"
                  step="0.0001"
                  value={plannedQty}
                  onChange={(event) => changePlannedQty(event.target.value)}
                  disabled={!isFormEditable}
                  className={fieldClass(!isFormEditable)}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Kho xuất NVL
                <select
                  required
                  value={sourceWarehouseId}
                  onChange={(event) => setSourceWarehouseId(event.target.value)}
                  disabled={!isFormEditable}
                  className={fieldClass(!isFormEditable)}
                >
                  <option value="">Chọn kho xuất</option>
                  {eligibleWarehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.code} — {warehouse.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Kho nhập thành phẩm
                <select
                  required
                  value={targetWarehouseId}
                  onChange={(event) => setTargetWarehouseId(event.target.value)}
                  disabled={!isFormEditable}
                  className={fieldClass(!isFormEditable)}
                >
                  <option value="">Chọn kho nhập</option>
                  {eligibleWarehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.code} — {warehouse.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Ngày kế hoạch
                <input
                  type="date"
                  required
                  value={orderDate}
                  onChange={(event) => setOrderDate(event.target.value)}
                  disabled={!isFormEditable}
                  className={fieldClass(!isFormEditable)}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 md:col-span-4">
                Ghi chú
                <textarea
                  rows={2}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  disabled={!isFormEditable}
                  className={`w-full rounded border border-slate-300 px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none ${
                    !isFormEditable ? "bg-slate-100 text-slate-500" : "bg-white"
                  }`}
                />
              </label>
            </div>

            <div className="border-t border-slate-200">
              <div className="flex items-center justify-between bg-slate-50 px-4 py-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-700">
                    Nhu cầu nguyên vật liệu
                  </h4>
                  <p className="text-[10px] text-slate-500">
                    {selectedBom
                      ? `BOM ${selectedBom.code} · SL đầu ra ${Number(
                          selectedBom.output_qty
                        ).toLocaleString("vi-VN")} · có thể chỉnh lượng thực tế khi DRAFT`
                      : "Chọn BOM ACTIVE để tự động bung định mức"}
                  </p>
                </div>
                <span className="text-[11px] text-slate-500">
                  {lines.length} dòng
                </span>
              </div>
              <div className="max-h-64 min-w-0 overflow-auto">
                <table className="w-full min-w-[860px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="border-b border-slate-300 px-2 py-1.5">#</th>
                      <th className="border-b border-slate-300 px-2 py-1.5">Mã NVL</th>
                      <th className="border-b border-slate-300 px-2 py-1.5">Tên NVL</th>
                      <th className="border-b border-slate-300 px-2 py-1.5">ĐVT</th>
                      <th className="border-b border-slate-300 px-2 py-1.5 text-right">ĐM / đầu ra</th>
                      <th className="border-b border-slate-300 px-2 py-1.5 text-right">Hao hụt %</th>
                      <th className="w-36 border-b border-slate-300 px-2 py-1.5 text-right">SL thực tế</th>
                      <th className="border-b border-slate-300 px-2 py-1.5">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-3 py-6 text-center text-slate-500"
                        >
                          Chưa có dòng NVL; hãy chọn một BOM ACTIVE.
                        </td>
                      </tr>
                    ) : (
                      lines.map((line, index) => (
                        <tr
                          key={line.key}
                          className={index % 2 ? "bg-slate-50/60" : ""}
                        >
                          <td className="border-b border-slate-200 px-2 py-1 text-slate-400">
                            {index + 1}
                          </td>
                          <td className="border-b border-slate-200 px-2 py-1 font-medium">
                            {line.materialCode}
                          </td>
                          <td className="border-b border-slate-200 px-2 py-1">
                            {line.materialName}
                          </td>
                          <td className="border-b border-slate-200 px-2 py-1 text-slate-500">
                            {line.unit}
                          </td>
                          <td className="border-b border-slate-200 px-2 py-1 text-right tabular-nums">
                            {line.qtyPerOutput.toLocaleString("vi-VN")}
                          </td>
                          <td className="border-b border-slate-200 px-2 py-1 text-right tabular-nums">
                            {line.scrapRate.toLocaleString("vi-VN")}%
                          </td>
                          <td className="border-b border-slate-200 px-2 py-1">
                            <input
                              type="number"
                              min="0.0001"
                              step="0.0001"
                              required
                              value={line.requiredQty}
                              disabled={!isFormEditable}
                              onChange={(event) =>
                                setLines((current) =>
                                  current.map((currentLine, lineIndex) =>
                                    lineIndex === index
                                      ? {
                                          ...currentLine,
                                          requiredQty: event.target.value,
                                        }
                                      : currentLine
                                  )
                                )
                              }
                              className={`${fieldClass(!isFormEditable)} text-right tabular-nums`}
                            />
                          </td>
                          <td className="border-b border-slate-200 px-2 py-1">
                            <input
                              value={line.note}
                              disabled={!isFormEditable}
                              onChange={(event) =>
                                setLines((current) =>
                                  current.map((currentLine, lineIndex) =>
                                    lineIndex === index
                                      ? { ...currentLine, note: event.target.value }
                                      : currentLine
                                  )
                                )
                              }
                              className={fieldClass(!isFormEditable)}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-4 py-2">
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-3 text-xs hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" />
                Đóng
              </button>
              {!readOnly && (
                <button
                  type="submit"
                  disabled={!isFormEditable || saving}
                  title={
                    isFormEditable
                      ? "Lưu lệnh ở trạng thái DRAFT"
                      : "Bạn không có quyền tạo/sửa"
                  }
                  className="inline-flex h-7 items-center gap-1 rounded border border-blue-700 bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Đang lưu..." : "Lưu nháp"}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
