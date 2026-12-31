"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, RefreshCw, Save, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type BranchRow = Database["public"]["Tables"]["branches"]["Row"];

export function BranchesAdminView() {
  const { configured, hasPermission } = useAuth();
  const [rows, setRows] = useState<BranchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [taxCode, setTaxCode] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");

  const canCreate = hasPermission("system.create");
  const canEdit = hasPermission("system.edit");
  const canExport = hasPermission("system.export");

  const loadRows = useCallback(async () => {
    if (!configured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("branches")
        .select("*")
        .order("code");
      if (error) throw error;
      setRows(data ?? []);
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Không thể tải danh sách chi nhánh.",
      });
    } finally {
      setLoading(false);
    }
  }, [configured]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const resetForm = () => {
    setEditingId(null);
    setCode("");
    setName("");
    setTaxCode("");
    setAddress("");
    setPhone("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId ? !canEdit : !canCreate) return;
    setNotice(null);
    setSaving(true);
    try {
      const normalizedCode = code.trim().toUpperCase();
      const normalizedName = name.trim();
      if (!normalizedCode) throw new Error("Mã chi nhánh không được để trống.");
      if (!normalizedName) throw new Error("Tên chi nhánh không được để trống.");
      const supabase = createSupabaseBrowserClient();
      if (editingId) {
        const { data, error } = await supabase
          .from("branches")
          .update({
            code: normalizedCode,
            name: normalizedName,
            tax_code: taxCode.trim() || null,
            address: address.trim() || null,
            phone: phone.trim() || null,
          })
          .eq("id", editingId)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Không tìm thấy chi nhánh cần cập nhật.");
        setNotice({ type: "ok", text: `Đã cập nhật chi nhánh ${normalizedCode}.` });
      } else {
        const { error } = await supabase.from("branches").insert({
          code: normalizedCode,
          name: normalizedName,
          tax_code: taxCode.trim() || null,
          address: address.trim() || null,
          phone: phone.trim() || null,
          is_active: true,
        });
        if (error) throw error;
        setNotice({ type: "ok", text: `Đã thêm chi nhánh ${normalizedCode}.` });
      }
      resetForm();
      await loadRows();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Lỗi lưu chi nhánh.",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: BranchRow) => {
    if (!canEdit) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("branches")
        .update({ is_active: !row.is_active })
        .eq("id", row.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Không tìm thấy chi nhánh cần đổi trạng thái.");
      setNotice({
        type: "ok",
        text: `Đã ${row.is_active ? "ngừng" : "kích hoạt"} chi nhánh ${row.code}.`,
      });
      await loadRows();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error
          ? `Không thể đổi trạng thái chi nhánh: ${err.message}`
          : "Không thể đổi trạng thái chi nhánh.",
      });
    }
  };

  const columns: ColumnDef<BranchRow, unknown>[] = [
    { accessorKey: "code", header: "Mã CN" },
    { accessorKey: "name", header: "Tên chi nhánh" },
    { accessorKey: "tax_code", header: "Mã số thuế" },
    { accessorKey: "phone", header: "Điện thoại" },
    { accessorKey: "address", header: "Địa chỉ" },
    {
      accessorKey: "is_active",
      header: "Trạng thái",
      cell: ({ row }) => (
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => void toggleActive(row.original)}
          className="disabled:cursor-not-allowed disabled:opacity-60"
          title={canEdit ? "Bấm để bật/tắt chi nhánh" : "Cần quyền system.edit"}
        >
          <StatusBadge status={row.original.is_active ? "ACTIVE" : "INACTIVE"} />
        </button>
      ),
    },
    {
      id: "actions",
      header: "Thao tác",
      cell: ({ row }) =>
        canEdit ? (
          <button
            type="button"
            onClick={() => {
              const b = row.original;
              setEditingId(b.id);
              setCode(b.code);
              setName(b.name);
              setTaxCode(b.tax_code ?? "");
              setAddress(b.address ?? "");
              setPhone(b.phone ?? "");
            }}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] hover:bg-blue-50 hover:text-blue-700"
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
    <div className="flex h-full flex-col gap-2">
      {(canCreate || (editingId && canEdit)) && (
        <form
          onSubmit={handleSubmit}
          className="rounded border border-slate-300 bg-white p-2.5 shadow-sm"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-[#1e3a5f]">
              {editingId ? "Sửa chi nhánh" : "Thêm chi nhánh mới"} (Supabase Live)
            </span>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] hover:bg-slate-100"
              >
                <X className="h-3 w-3" /> Hủy sửa
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Mã CN (VD: DN) *"
              className="h-7 rounded border border-slate-300 px-2 font-mono text-xs uppercase"
            />
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tên chi nhánh *"
              className="h-7 rounded border border-slate-300 px-2 text-xs"
            />
            <input
              type="text"
              value={taxCode}
              onChange={(e) => setTaxCode(e.target.value)}
              placeholder="Mã số thuế"
              className="h-7 rounded border border-slate-300 px-2 text-xs"
            />
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Điện thoại"
              className="h-7 rounded border border-slate-300 px-2 text-xs"
            />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Địa chỉ"
              className="h-7 rounded border border-slate-300 px-2 text-xs"
            />
            <button
              type="submit"
              disabled={saving}
              className="flex h-7 items-center justify-center gap-1 rounded bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {editingId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {editingId ? "Cập nhật" : "Thêm CN"}
            </button>
          </div>
          {notice && (
            <div
              className={`mt-2 rounded border px-2.5 py-1 text-xs ${
                notice.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {notice.text}
            </div>
          )}
        </form>
      )}

      <div className="min-h-0 flex-1">
        <ErpDataTable
          title="1.1 Danh mục chi nhánh"
          subtitle="Dữ liệu trực tiếp từ bảng public.branches trên Supabase"
          data={rows}
          columns={columns}
          exportFileName="chi-nhanh"
          canExport={canExport}
          toolbarExtra={
            <button
              type="button"
              onClick={() => void loadRows()}
              className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs hover:bg-slate-100"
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
