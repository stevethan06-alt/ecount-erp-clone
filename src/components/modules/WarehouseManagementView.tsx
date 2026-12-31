"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, RefreshCw, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type WarehouseRow = Database["public"]["Tables"]["warehouses"]["Row"];
type BranchRow = Pick<
  Database["public"]["Tables"]["branches"]["Row"],
  "id" | "code" | "name" | "is_active"
>;
type WarehouseWithBranch = Pick<
  WarehouseRow,
  "id" | "code" | "name" | "branch_id" | "wh_type" | "is_active"
> & {
  branch: Pick<BranchRow, "code" | "name"> | null;
};
type WarehouseType = WarehouseRow["wh_type"];

const WAREHOUSE_TYPES: { value: WarehouseType; label: string }[] = [
  { value: "STANDARD", label: "Kho tiêu chuẩn" },
  { value: "FACTORY", label: "Kho nhà máy" },
  { value: "OUTSOURCE", label: "Kho gia công ngoài" },
  { value: "DEFECTIVE", label: "Kho hàng lỗi" },
];

export function WarehouseManagementView() {
  const { configured, hasPermission } = useAuth();
  const [rows, setRows] = useState<WarehouseWithBranch[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [branchId, setBranchId] = useState("");
  const [warehouseType, setWarehouseType] = useState<WarehouseType>("STANDARD");

  const canCreate = hasPermission("master.create");
  const canEdit = hasPermission("master.edit");
  const canExport = hasPermission("master.export");

  const loadRows = useCallback(async () => {
    if (!configured) {
      setRows([]);
      setBranches([]);
      setLoading(false);
      return false;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const [warehouseResult, branchResult] = await Promise.all([
        supabase
          .from("warehouses")
          .select(
            "id, code, name, branch_id, wh_type, is_active, branch:branches!warehouses_branch_id_fkey(code, name)"
          )
          .order("code"),
        supabase
          .from("branches")
          .select("id, code, name, is_active")
          .order("code"),
      ]);

      if (warehouseResult.error) throw warehouseResult.error;
      if (branchResult.error) throw branchResult.error;
      setRows(warehouseResult.data ?? []);
      setBranches(branchResult.data ?? []);
      return true;
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? `Không tải được danh mục kho: ${error.message}`
            : "Không tải được danh mục kho từ Supabase.",
      });
      setRows([]);
      return false;
    } finally {
      setLoading(false);
    }
  }, [configured]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const resetForm = () => {
    setDialogOpen(false);
    setEditingId(null);
    setCode("");
    setName("");
    setBranchId("");
    setWarehouseType("STANDARD");
  };

  const openCreate = () => {
    setEditingId(null);
    setCode("");
    setName("");
    setBranchId(branches.find((branch) => branch.is_active)?.id ?? "");
    setWarehouseType("STANDARD");
    setDialogOpen(true);
  };

  const openEdit = (row: WarehouseWithBranch) => {
    setEditingId(row.id);
    setCode(row.code);
    setName(row.name);
    setBranchId(row.branch_id);
    setWarehouseType(row.wh_type);
    setDialogOpen(true);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingId ? !canEdit : !canCreate) return;
    setSaving(true);
    setNotice(null);
    try {
      const normalizedCode = code.trim().toUpperCase();
      const normalizedName = name.trim();
      const normalizedBranchId = branchId.trim();
      if (!normalizedCode) throw new Error("Mã kho không được để trống.");
      if (!normalizedName) throw new Error("Tên kho không được để trống.");
      if (!normalizedBranchId || !branches.some((branch) => branch.id === normalizedBranchId)) {
        throw new Error("Vui lòng chọn chi nhánh hợp lệ.");
      }
      const supabase = createSupabaseBrowserClient();
      const values = {
        code: normalizedCode,
        name: normalizedName,
        branch_id: normalizedBranchId,
        wh_type: warehouseType,
      };
      if (editingId) {
        const { data, error } = await supabase
          .from("warehouses")
          .update(values)
          .eq("id", editingId)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Không tìm thấy kho cần cập nhật.");
      } else {
        const { error } = await supabase.from("warehouses").insert(values);
        if (error) throw error;
      }

      resetForm();
      if (await loadRows()) {
        setNotice({
          type: "ok",
          text: editingId
            ? `Đã cập nhật kho ${values.code}.`
            : `Đã thêm kho ${values.code}.`,
        });
      }
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? `Không lưu được kho: ${error.message}`
            : "Không lưu được kho lên Supabase.",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: WarehouseWithBranch) => {
    if (!canEdit) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("warehouses")
        .update({ is_active: !row.is_active })
        .eq("id", row.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Không tìm thấy kho cần đổi trạng thái.");
      if (await loadRows()) {
        setNotice({
          type: "ok",
          text: `Đã ${row.is_active ? "tắt" : "bật"} kho ${row.code}.`,
        });
      }
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? `Không đổi được trạng thái kho: ${error.message}`
            : "Không đổi được trạng thái kho trên Supabase.",
      });
    }
  };

  const columns: ColumnDef<WarehouseWithBranch, unknown>[] = [
    { accessorKey: "code", header: "Mã kho" },
    { accessorKey: "name", header: "Tên kho" },
    {
      id: "branch",
      header: "Chi nhánh",
      accessorFn: (row) =>
        row.branch ? `${row.branch.code} — ${row.branch.name}` : row.branch_id,
    },
    {
      accessorKey: "wh_type",
      header: "Loại kho",
      cell: ({ getValue }) =>
        WAREHOUSE_TYPES.find((type) => type.value === getValue())?.label ??
        String(getValue()),
    },
    {
      accessorKey: "is_active",
      header: "Trạng thái",
      cell: ({ row }) => (
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => void toggleActive(row.original)}
          className="disabled:cursor-not-allowed disabled:opacity-60"
          title={canEdit ? "Bấm để bật/tắt kho" : "Cần quyền master.edit"}
        >
          <StatusBadge status={row.original.is_active ? "ACTIVE" : "INACTIVE"} />
        </button>
      ),
    },
    {
      id: "actions",
      header: "Thao tác",
      enableGlobalFilter: false,
      enableSorting: false,
      cell: ({ row }) =>
        canEdit ? (
          <button
            type="button"
            onClick={() => openEdit(row.original)}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Sửa
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2">
      {notice && (
        <div
          role={notice.type === "err" ? "alert" : "status"}
          className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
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

      {!configured && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          Supabase chưa được cấu hình. Danh mục kho chỉ hiển thị dữ liệu trực tiếp khi kết nối Supabase Live.
        </div>
      )}

      <div className="min-h-0 min-w-0 flex-1">
        <ErpDataTable
          title="2.2 Danh mục Kho hàng"
          subtitle="Dữ liệu trực tiếp từ public.warehouses, liên kết public.branches"
          data={rows}
          columns={columns}
          exportFileName="danh-muc-kho"
          canExport={canExport}
          toolbarExtra={
            <>
              <button
                type="button"
                onClick={() => void loadRows()}
                disabled={loading || !configured}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                />
                Tải lại
              </button>
              {canCreate && (
                <button
                  type="button"
                  onClick={openCreate}
                  disabled={!configured}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-indigo-600 px-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm kho mới
                </button>
              )}
            </>
          }
        />
      </div>

      {dialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) resetForm();
          }}
        >
          <form
            onSubmit={(event) => void handleSubmit(event)}
            className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl"
            aria-labelledby="warehouse-dialog-title"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h2
                  id="warehouse-dialog-title"
                  className="text-sm font-semibold text-slate-800"
                >
                  {editingId ? "Sửa thông tin kho" : "Thêm kho mới"}
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Lưu trực tiếp vào public.warehouses
                </p>
              </div>
              <button
                type="button"
                onClick={resetForm}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Mã kho
                <input
                  required
                  maxLength={30}
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="h-9 rounded-md border border-slate-200 px-2.5 font-mono text-xs uppercase"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Tên kho
                <input
                  required
                  maxLength={150}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="h-9 rounded-md border border-slate-200 px-2.5 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Chi nhánh
                <select
                  required
                  value={branchId}
                  onChange={(event) => setBranchId(event.target.value)}
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Chọn chi nhánh</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.code} — {branch.name}
                      {!branch.is_active ? " (ngừng hoạt động)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                Loại kho
                <select
                  value={warehouseType}
                  onChange={(event) =>
                    setWarehouseType(event.target.value as WarehouseType)
                  }
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                >
                  {WAREHOUSE_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
              <button
                type="button"
                onClick={resetForm}
                className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving || (editingId ? !canEdit : !canCreate)}
                className="h-8 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Đang lưu..." : editingId ? "Lưu thay đổi" : "Thêm kho"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
