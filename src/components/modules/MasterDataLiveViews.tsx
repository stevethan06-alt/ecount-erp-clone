"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, RefreshCw, Save, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type ItemRow = Database["public"]["Tables"]["items"]["Row"];
type ItemCategoryRow = Database["public"]["Tables"]["item_categories"]["Row"];
type PartnerRow = Database["public"]["Tables"]["partners"]["Row"];
type AccountRow = Database["public"]["Tables"]["chart_of_accounts"]["Row"];
type BankRow = Database["public"]["Tables"]["bank_accounts"]["Row"];
type BranchOption = Pick<
  Database["public"]["Tables"]["branches"]["Row"],
  "id" | "code" | "name"
>;
type Notice = { type: "ok" | "err"; text: string };

const ITEM_TYPES = [
  ["GOODS", "Hàng hóa"],
  ["RAW_MATERIAL", "Nguyên vật liệu"],
  ["SEMI_FINISHED", "Bán thành phẩm"],
  ["FINISHED", "Thành phẩm"],
  ["SERVICE", "Dịch vụ"],
] as const;
const PARTNER_TYPES = [
  ["CUSTOMER", "Khách hàng"],
  ["SUPPLIER", "Nhà cung cấp"],
  ["BOTH", "Khách hàng & NCC"],
] as const;
const ACCOUNT_GROUPS = [
  ["ASSET", "Tài sản"],
  ["LIABILITY", "Nợ phải trả"],
  ["EQUITY", "Vốn chủ sở hữu"],
  ["REVENUE", "Doanh thu"],
  ["EXPENSE", "Chi phí"],
] as const;
const NORMAL_SIDES = [
  ["DEBIT", "Dư Nợ"],
  ["CREDIT", "Dư Có"],
] as const;
const BANK_TYPES = [
  ["CASH", "Tiền mặt"],
  ["BANK", "Ngân hàng"],
] as const;

function getErrorText(error: unknown, fallback: string) {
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

function requiredText(value: string, label: string) {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} không được để trống.`);
  return normalized;
}

function optionalText(value: string) {
  return value.trim() || null;
}

function nonNegativeNumber(value: string, label: string, integer = false) {
  if (!value.trim()) throw new Error(`${label} không được để trống.`);
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || (integer && !Number.isInteger(parsed))) {
    throw new Error(`${label} phải là số ${integer ? "nguyên " : ""}không âm.`);
  }
  return parsed;
}

function MasterDataShell<T extends object>({
  title,
  subtitle,
  rows,
  columns,
  loading,
  notice,
  configured,
  canCreate,
  canExport,
  onRefresh,
  onCreate,
  extraActions,
  children,
}: {
  title: string;
  subtitle?: string;
  rows: T[];
  columns: ColumnDef<T, unknown>[];
  loading: boolean;
  notice: Notice | null;
  configured: boolean;
  canCreate: boolean;
  canExport: boolean;
  onRefresh: () => Promise<unknown>;
  onCreate: () => void;
  extraActions?: React.ReactNode;
  children?: React.ReactNode;
}) {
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
        </div>
      )}
      {!configured && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          Supabase chưa được cấu hình. Danh mục này không thể tải hoặc lưu dữ liệu.
        </div>
      )}
      <div className="min-h-0 min-w-0 flex-1">
        <ErpDataTable
          title={title}
          subtitle={subtitle}
          data={rows}
          columns={columns}
          exportFileName={title
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")}
          canExport={canExport}
          toolbarExtra={
            <>
              {extraActions}
              <button
                type="button"
                onClick={() => void onRefresh()}
                disabled={loading || !configured}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Tải lại
              </button>
              {canCreate && (
                <button
                  type="button"
                  onClick={onCreate}
                  disabled={!configured}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-indigo-600 px-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm mới
                </button>
              )}
            </>
          }
        />
      </div>
      {children}
    </div>
  );
}

function MasterFormDialog({
  title,
  saving,
  notice,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  saving: boolean;
  notice?: Notice | null;
  onClose: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-3xl rounded-lg border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {notice?.type === "err" && (
          <div role="alert" className="mx-4 mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {notice.text}
          </div>
        )}
        <div className="grid max-h-[70vh] gap-3 overflow-y-auto p-4 sm:grid-cols-2">
          {children}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-8 items-center gap-1 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Đang lưu..." : "Lưu"}
          </button>
        </div>
      </form>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  required = false,
  type = "text",
  min,
  max,
  step,
  maxLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-slate-600">
      {label}
      <input
        type={type}
        required={required}
        min={min}
        max={max}
        step={step}
        maxLength={maxLength}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 min-w-0 rounded-md border border-slate-200 px-2.5 text-xs tabular-nums focus:border-indigo-400 focus:outline-none"
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  required?: boolean;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-slate-600">
      {label}
      <select
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2.5 text-xs focus:border-indigo-400 focus:outline-none"
      >
        {!required && <option value="">— Không chọn —</option>}
        {required && <option value="">Chọn {label.toLowerCase()}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex h-9 items-center gap-2 text-xs text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
      />
      {label}
    </label>
  );
}

function NumericCell({ value }: { value: unknown }) {
  const number = Number(value ?? 0);
  return (
    <span className="block text-right tabular-nums">
      {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(number)}
    </span>
  );
}

export function ItemManagementView() {
  const { configured, hasPermission } = useAuth();
  const [rows, setRows] = useState<ItemRow[]>([]);
  const [categories, setCategories] = useState<ItemCategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [itemType, setItemType] = useState<ItemRow["item_type"]>("GOODS");
  const [categoryId, setCategoryId] = useState("");
  const [unit, setUnit] = useState("");
  const [spec, setSpec] = useState("");
  const [barcode, setBarcode] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("0");
  const [salePrice, setSalePrice] = useState("0");
  const [vatRate, setVatRate] = useState("10");
  const [safetyStock, setSafetyStock] = useState("0");
  const [isActive, setIsActive] = useState(true);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [categoryCode, setCategoryCode] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [categoryParentId, setCategoryParentId] = useState("");
  const [categorySaving, setCategorySaving] = useState(false);

  const canCreate = hasPermission("master.create");
  const canEdit = hasPermission("master.edit");
  const canExport = hasPermission("master.export");

  const loadData = useCallback(async () => {
    if (!configured) {
      setRows([]);
      setCategories([]);
      setLoading(false);
      return false;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const [itemResult, categoryResult] = await Promise.all([
        supabase.from("items").select("*").order("code"),
        supabase.from("item_categories").select("*").order("code"),
      ]);
      if (itemResult.error) throw new Error(`Hàng hóa: ${itemResult.error.message}`);
      if (categoryResult.error) throw new Error(`Nhóm hàng: ${categoryResult.error.message}`);
      setRows(itemResult.data ?? []);
      setCategories(categoryResult.data ?? []);
      setNotice((current) => (current?.type === "err" ? null : current));
      return true;
    } catch (error) {
      setRows([]);
      setCategories([]);
      setNotice({ type: "err", text: getErrorText(error, "Không tải được danh mục hàng hóa") });
      return false;
    } finally {
      setLoading(false);
    }
  }, [configured]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setDialogOpen(false);
    setEditingId(null);
    setCode("");
    setName("");
    setItemType("GOODS");
    setCategoryId("");
    setUnit("");
    setSpec("");
    setBarcode("");
    setPurchasePrice("0");
    setSalePrice("0");
    setVatRate("10");
    setSafetyStock("0");
    setIsActive(true);
  };

  const openCreate = () => {
    resetForm();
    setDialogOpen(true);
  };

  const openEdit = useCallback((row: ItemRow) => {
    setEditingId(row.id);
    setCode(row.code);
    setName(row.name);
    setItemType(row.item_type);
    setCategoryId(row.category_id ?? "");
    setUnit(row.unit);
    setSpec(row.spec ?? "");
    setBarcode(row.barcode ?? "");
    setPurchasePrice(String(row.standard_purchase_price));
    setSalePrice(String(row.standard_sale_price));
    setVatRate(String(row.vat_rate));
    setSafetyStock(String(row.safety_stock));
    setIsActive(row.is_active);
    setDialogOpen(true);
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingId ? !canEdit : !canCreate) return;
    setSaving(true);
    setNotice(null);
    try {
      const normalizedCode = requiredText(code, "Mã hàng").toUpperCase();
      const normalizedName = requiredText(name, "Tên hàng");
      const normalizedUnit = requiredText(unit, "Đơn vị tính");
      const categoryValue = categoryId.trim();
      if (categoryValue && !categories.some((category) => category.id === categoryValue)) {
        throw new Error("Nhóm hàng đã chọn không tồn tại.");
      }
      const vat = nonNegativeNumber(vatRate, "Thuế VAT");
      if (vat > 100) throw new Error("Thuế VAT phải nằm trong khoảng 0–100%.");
      const values = {
        code: normalizedCode,
        name: normalizedName,
        item_type: itemType,
        category_id: categoryValue || null,
        unit: normalizedUnit,
        spec: optionalText(spec),
        barcode: optionalText(barcode),
        standard_purchase_price: nonNegativeNumber(purchasePrice, "Giá mua"),
        standard_sale_price: nonNegativeNumber(salePrice, "Giá bán"),
        vat_rate: vat,
        safety_stock: nonNegativeNumber(safetyStock, "Tồn an toàn"),
        is_active: isActive,
      };
      const supabase = createSupabaseBrowserClient();
      if (editingId) {
        const { data, error } = await supabase
          .from("items")
          .update(values)
          .eq("id", editingId)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Không tìm thấy hàng hóa cần cập nhật.");
      } else {
        const { error } = await supabase.from("items").insert(values);
        if (error) throw error;
      }
      resetForm();
      if (await loadData()) {
        setNotice({
          type: "ok",
          text: `Đã ${editingId ? "cập nhật" : "thêm"} hàng hóa ${normalizedCode}.`,
        });
      }
    } catch (error) {
      setNotice({ type: "err", text: getErrorText(error, "Không lưu được hàng hóa") });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = useCallback(async (row: ItemRow) => {
    if (!canEdit) return;
    setNotice(null);
    try {
      const { data, error } = await createSupabaseBrowserClient()
        .from("items")
        .update({ is_active: !row.is_active })
        .eq("id", row.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Không tìm thấy hàng hóa cần đổi trạng thái.");
      if (await loadData()) {
        setNotice({ type: "ok", text: `Đã ${row.is_active ? "tắt" : "bật"} hàng ${row.code}.` });
      }
    } catch (error) {
      setNotice({ type: "err", text: getErrorText(error, "Không đổi được trạng thái hàng hóa") });
    }
  }, [canEdit, loadData]);

  const resetCategoryForm = () => {
    setEditingCategoryId(null);
    setCategoryCode("");
    setCategoryName("");
    setCategoryParentId("");
  };

  const editCategory = (category: ItemCategoryRow) => {
    setEditingCategoryId(category.id);
    setCategoryCode(category.code);
    setCategoryName(category.name);
    setCategoryParentId(category.parent_id ?? "");
  };

  const saveCategory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingCategoryId ? !canEdit : !canCreate) return;
    setCategorySaving(true);
    setNotice(null);
    try {
      const normalizedCode = requiredText(categoryCode, "Mã nhóm hàng").toUpperCase();
      const normalizedName = requiredText(categoryName, "Tên nhóm hàng");
      const parentValue = categoryParentId.trim();
      if (parentValue === editingCategoryId) {
        throw new Error("Nhóm hàng không thể là nhóm cha của chính nó.");
      }
      if (parentValue && !categories.some((category) => category.id === parentValue)) {
        throw new Error("Nhóm cha đã chọn không tồn tại.");
      }
      const values = {
        code: normalizedCode,
        name: normalizedName,
        parent_id: parentValue || null,
      };
      const supabase = createSupabaseBrowserClient();
      if (editingCategoryId) {
        const { data, error } = await supabase
          .from("item_categories")
          .update(values)
          .eq("id", editingCategoryId)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Không tìm thấy nhóm hàng cần cập nhật.");
      } else {
        const { error } = await supabase.from("item_categories").insert(values);
        if (error) throw error;
      }
      const wasEditing = Boolean(editingCategoryId);
      resetCategoryForm();
      if (await loadData()) {
        setNotice({
          type: "ok",
          text: `Đã ${wasEditing ? "cập nhật" : "thêm"} nhóm hàng ${normalizedCode}.`,
        });
      }
    } catch (error) {
      setNotice({ type: "err", text: getErrorText(error, "Không lưu được nhóm hàng") });
    } finally {
      setCategorySaving(false);
    }
  };

  const itemColumns = useMemo<ColumnDef<ItemRow, unknown>[]>(
    () => [
      { accessorKey: "code", header: "Mã hàng" },
      { accessorKey: "name", header: "Tên hàng hóa" },
      {
        id: "category",
        header: "Nhóm hàng",
        accessorFn: (row) => categories.find((category) => category.id === row.category_id)?.name ?? "—",
      },
      { accessorKey: "item_type", header: "Loại" },
      { accessorKey: "unit", header: "ĐVT" },
      {
        accessorKey: "standard_purchase_price",
        header: "Giá mua",
        cell: ({ getValue }) => <NumericCell value={getValue()} />,
      },
      {
        accessorKey: "standard_sale_price",
        header: "Giá bán",
        cell: ({ getValue }) => <NumericCell value={getValue()} />,
      },
      {
        accessorKey: "vat_rate",
        header: "VAT %",
        cell: ({ getValue }) => <NumericCell value={getValue()} />,
      },
      {
        accessorKey: "safety_stock",
        header: "Tồn an toàn",
        cell: ({ getValue }) => <NumericCell value={getValue()} />,
      },
      {
        accessorKey: "is_active",
        header: "Trạng thái",
        cell: ({ getValue }) => <StatusBadge status={getValue() ? "ACTIVE" : "INACTIVE"} />,
      },
      {
        id: "actions",
        header: "Thao tác",
        enableGlobalFilter: false,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center gap-1">
            {canEdit ? (
              <>
                <button type="button" onClick={() => openEdit(row.original)} className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-[11px] hover:bg-slate-50">
                  <Pencil className="h-3 w-3" /> Sửa
                </button>
                <button type="button" onClick={() => void toggleActive(row.original)} className="h-7 rounded border border-slate-200 px-2 text-[11px] hover:bg-slate-50">
                  {row.original.is_active ? "Tắt" : "Bật"}
                </button>
              </>
            ) : "—"}
          </div>
        ),
      },
    ],
    [categories, canEdit, openEdit, toggleActive]
  );

  return (
    <MasterDataShell
      title="2.1 Danh mục Hàng hóa / Vật tư / Thành phẩm"
      subtitle="Dữ liệu trực tiếp từ public.items và public.item_categories"
      rows={rows}
      columns={itemColumns}
      loading={loading}
      notice={notice}
      configured={configured}
      canCreate={canCreate}
      canExport={hasPermission("master.export")}
      onRefresh={loadData}
      onCreate={openCreate}
      extraActions={
        (canCreate || canEdit) && (
          <button
            type="button"
            onClick={() => {
              resetCategoryForm();
              setCategoryDialogOpen(true);
            }}
            disabled={!configured}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Nhóm hàng
          </button>
        )
      }
    >
      {dialogOpen && (
        <MasterFormDialog
          title={editingId ? "Sửa hàng hóa" : "Thêm hàng hóa"}
          saving={saving}
          notice={notice}
          onClose={resetForm}
          onSubmit={(event) => void handleSubmit(event)}
        >
          <TextField label="Mã hàng" required value={code} onChange={setCode} maxLength={50} />
          <TextField label="Tên hàng" required value={name} onChange={setName} maxLength={200} />
          <SelectField
            label="Loại hàng"
            required
            value={itemType}
            onChange={setItemType}
            options={ITEM_TYPES.map(([value, label]) => ({ value, label }))}
          />
          <SelectField
            label="Nhóm hàng"
            value={categoryId}
            onChange={setCategoryId}
            options={categories.map((category) => ({
              value: category.id,
              label: `${category.code} — ${category.name}${category.is_active ? "" : " (ngừng)"}`,
            }))}
          />
          <TextField label="Đơn vị tính" required value={unit} onChange={setUnit} maxLength={30} />
          <TextField label="Quy cách" value={spec} onChange={setSpec} maxLength={200} />
          <TextField label="Mã vạch" value={barcode} onChange={setBarcode} maxLength={60} />
          <TextField label="Giá mua chuẩn" type="number" min={0} step={0.01} value={purchasePrice} onChange={setPurchasePrice} />
          <TextField label="Giá bán chuẩn" type="number" min={0} step={0.01} value={salePrice} onChange={setSalePrice} />
          <TextField label="VAT (%)" type="number" min={0} max={100} step={0.01} value={vatRate} onChange={setVatRate} />
          <TextField label="Tồn an toàn" type="number" min={0} step={0.001} value={safetyStock} onChange={setSafetyStock} />
          <CheckboxField label="Đang hoạt động" checked={isActive} onChange={setIsActive} />
        </MasterFormDialog>
      )}
      {categoryDialogOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/35 p-4">
          <section className="w-full max-w-xl rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-800">Quản lý nhóm hàng</h2>
              <button type="button" onClick={() => setCategoryDialogOpen(false)} aria-label="Đóng" className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[65vh] space-y-4 overflow-y-auto p-4">
              {notice?.type === "err" && (
                <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {notice.text}
                </div>
              )}
              <form onSubmit={(event) => void saveCategory(event)} className="grid gap-2 sm:grid-cols-2">
                <TextField label="Mã nhóm" required value={categoryCode} onChange={setCategoryCode} maxLength={50} />
                <TextField label="Tên nhóm" required value={categoryName} onChange={setCategoryName} maxLength={150} />
                <SelectField
                  label="Nhóm cha"
                  value={categoryParentId}
                  onChange={setCategoryParentId}
                  options={categories
                    .filter((category) => category.id !== editingCategoryId)
                    .map((category) => ({ value: category.id, label: `${category.code} — ${category.name}` }))}
                />
                <div className="flex items-end gap-2">
                  <button type="submit" disabled={!configured || categorySaving || (editingCategoryId ? !canEdit : !canCreate)} className="inline-flex h-9 items-center gap-1 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white disabled:opacity-50">
                    <Save className="h-3.5 w-3.5" /> {categorySaving ? "Đang lưu..." : editingCategoryId ? "Cập nhật nhóm" : "Thêm nhóm"}
                  </button>
                  {editingCategoryId && <button type="button" onClick={resetCategoryForm} className="h-9 rounded-md border border-slate-200 px-3 text-xs">Hủy sửa</button>}
                </div>
              </form>
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr><th className="px-3 py-2">Mã nhóm</th><th className="px-3 py-2">Tên nhóm</th><th className="px-3 py-2">Trạng thái</th><th className="px-3 py-2">Thao tác</th></tr>
                  </thead>
                  <tbody>
                    {categories.map((category) => (
                      <tr key={category.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-mono">{category.code}</td>
                        <td className="px-3 py-2">{category.name}</td>
                        <td className="px-3 py-2"><StatusBadge status={category.is_active ? "ACTIVE" : "INACTIVE"} /></td>
                        <td className="px-3 py-2">
                          {canEdit && <button type="button" onClick={() => editCategory(category)} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px]"><Pencil className="h-3 w-3" /> Sửa</button>}
                        </td>
                      </tr>
                    ))}
                    {categories.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-500">Chưa có nhóm hàng.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}
    </MasterDataShell>
  );
}

export function PartnerManagementView() {
  const { configured, hasPermission } = useAuth();
  const [rows, setRows] = useState<PartnerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [partnerType, setPartnerType] = useState<PartnerRow["partner_type"]>("CUSTOMER");
  const [taxCode, setTaxCode] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [paymentTermDays, setPaymentTermDays] = useState("0");
  const [creditLimit, setCreditLimit] = useState("0");
  const [isActive, setIsActive] = useState(true);
  const canCreate = hasPermission("master.create");
  const canEdit = hasPermission("master.edit");

  const loadData = useCallback(async () => {
    if (!configured) {
      setRows([]);
      setLoading(false);
      return false;
    }
    setLoading(true);
    try {
      const { data, error } = await createSupabaseBrowserClient()
        .from("partners")
        .select("*")
        .order("code");
      if (error) throw error;
      setRows(data ?? []);
      setNotice((current) => (current?.type === "err" ? null : current));
      return true;
    } catch (error) {
      setRows([]);
      setNotice({ type: "err", text: getErrorText(error, "Không tải được danh mục đối tác") });
      return false;
    } finally {
      setLoading(false);
    }
  }, [configured]);

  useEffect(() => { void loadData(); }, [loadData]);

  const resetForm = () => {
    setDialogOpen(false); setEditingId(null); setCode(""); setName("");
    setPartnerType("CUSTOMER"); setTaxCode(""); setPhone(""); setEmail("");
    setAddress(""); setContactPerson(""); setPaymentTermDays("0");
    setCreditLimit("0"); setIsActive(true);
  };
  const openEdit = useCallback((row: PartnerRow) => {
    setEditingId(row.id); setCode(row.code); setName(row.name);
    setPartnerType(row.partner_type); setTaxCode(row.tax_code ?? "");
    setPhone(row.phone ?? ""); setEmail(row.email ?? ""); setAddress(row.address ?? "");
    setContactPerson(row.contact_person ?? ""); setPaymentTermDays(String(row.payment_term_days));
    setCreditLimit(String(row.credit_limit)); setIsActive(row.is_active); setDialogOpen(true);
  }, []);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingId ? !canEdit : !canCreate) return;
    setSaving(true); setNotice(null);
    try {
      const normalizedCode = requiredText(code, "Mã đối tác").toUpperCase();
      const normalizedName = requiredText(name, "Tên đối tác");
      const values = {
        code: normalizedCode,
        name: normalizedName,
        partner_type: partnerType,
        tax_code: optionalText(taxCode),
        phone: optionalText(phone),
        email: optionalText(email),
        address: optionalText(address),
        contact_person: optionalText(contactPerson),
        payment_term_days: nonNegativeNumber(paymentTermDays, "Số ngày thanh toán", true),
        credit_limit: nonNegativeNumber(creditLimit, "Hạn mức công nợ"),
        is_active: isActive,
      };
      const supabase = createSupabaseBrowserClient();
      if (editingId) {
        const { data, error } = await supabase
          .from("partners")
          .update(values)
          .eq("id", editingId)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Không tìm thấy đối tác cần cập nhật.");
      } else {
        const { error } = await supabase.from("partners").insert(values);
        if (error) throw error;
      }
      const wasEditing = Boolean(editingId); resetForm();
      if (await loadData()) setNotice({ type: "ok", text: `Đã ${wasEditing ? "cập nhật" : "thêm"} đối tác ${normalizedCode}.` });
    } catch (error) {
      setNotice({ type: "err", text: getErrorText(error, "Không lưu được đối tác") });
    } finally { setSaving(false); }
  };
  const toggleActive = useCallback(async (row: PartnerRow) => {
    if (!canEdit) return;
    setNotice(null);
    try {
      const { data, error } = await createSupabaseBrowserClient()
        .from("partners")
        .update({ is_active: !row.is_active })
        .eq("id", row.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Không tìm thấy đối tác cần đổi trạng thái.");
      if (await loadData()) setNotice({ type: "ok", text: `Đã ${row.is_active ? "tắt" : "bật"} đối tác ${row.code}.` });
    } catch (error) { setNotice({ type: "err", text: getErrorText(error, "Không đổi được trạng thái đối tác") }); }
  }, [canEdit, loadData]);

  const columns = useMemo<ColumnDef<PartnerRow, unknown>[]>(() => [
    { accessorKey: "code", header: "Mã đối tượng" },
    { accessorKey: "name", header: "Tên KH / NCC" },
    { accessorKey: "partner_type", header: "Loại" },
    { accessorKey: "tax_code", header: "Mã số thuế" },
    { accessorKey: "phone", header: "Điện thoại" },
    { accessorKey: "email", header: "Email" },
    { accessorKey: "contact_person", header: "Liên hệ" },
    { accessorKey: "payment_term_days", header: "Hạn TT (ngày)", cell: ({ getValue }) => <NumericCell value={getValue()} /> },
    { accessorKey: "credit_limit", header: "Hạn mức nợ", cell: ({ getValue }) => <NumericCell value={getValue()} /> },
    { accessorKey: "is_active", header: "Trạng thái", cell: ({ getValue }) => <StatusBadge status={getValue() ? "ACTIVE" : "INACTIVE"} /> },
    { id: "actions", header: "Thao tác", enableGlobalFilter: false, enableSorting: false, cell: ({ row }) => canEdit ? <div className="flex gap-1"><button type="button" onClick={() => openEdit(row.original)} className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-[11px]"><Pencil className="h-3 w-3" /> Sửa</button><button type="button" onClick={() => void toggleActive(row.original)} className="h-7 rounded border border-slate-200 px-2 text-[11px]">{row.original.is_active ? "Tắt" : "Bật"}</button></div> : "—" },
  ], [canEdit, openEdit, toggleActive]);

  return (
    <MasterDataShell title="2.3 Danh mục Khách hàng / Nhà cung cấp" subtitle="Dữ liệu trực tiếp từ public.partners; công nợ tính động từ journal_lines" rows={rows} columns={columns} loading={loading} notice={notice} configured={configured} canCreate={canCreate} canExport={hasPermission("master.export")} onRefresh={loadData} onCreate={() => { resetForm(); setDialogOpen(true); }}>
      {dialogOpen && <MasterFormDialog title={editingId ? "Sửa khách hàng / nhà cung cấp" : "Thêm khách hàng / nhà cung cấp"} saving={saving} notice={notice} onClose={resetForm} onSubmit={(event) => void submit(event)}>
        <TextField label="Mã đối tác" required value={code} onChange={setCode} maxLength={40} />
        <TextField label="Tên đối tác" required value={name} onChange={setName} maxLength={200} />
        <SelectField label="Loại đối tác" required value={partnerType} onChange={setPartnerType} options={PARTNER_TYPES.map(([value, label]) => ({ value, label }))} />
        <TextField label="Mã số thuế" value={taxCode} onChange={setTaxCode} maxLength={30} />
        <TextField label="Điện thoại" value={phone} onChange={setPhone} maxLength={40} />
        <TextField label="Email" type="email" value={email} onChange={setEmail} maxLength={150} />
        <TextField label="Người liên hệ" value={contactPerson} onChange={setContactPerson} maxLength={120} />
        <TextField label="Địa chỉ" value={address} onChange={setAddress} maxLength={300} />
        <TextField label="Hạn thanh toán (ngày)" type="number" min={0} step={1} value={paymentTermDays} onChange={setPaymentTermDays} />
        <TextField label="Hạn mức công nợ" type="number" min={0} step={0.01} value={creditLimit} onChange={setCreditLimit} />
        <CheckboxField label="Đang hoạt động" checked={isActive} onChange={setIsActive} />
      </MasterFormDialog>}
    </MasterDataShell>
  );
}

export function ChartOfAccountsManagementView() {
  const { configured, hasPermission } = useAuth();
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [accountGroup, setAccountGroup] = useState<AccountRow["account_group"]>("ASSET");
  const [normalSide, setNormalSide] = useState<AccountRow["normal_side"]>("DEBIT");
  const [parentCode, setParentCode] = useState("");
  const [isDetail, setIsDetail] = useState(true);
  const [trackPartner, setTrackPartner] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const canCreate = hasPermission("master.create");
  const canEdit = hasPermission("master.edit");

  const loadData = useCallback(async () => {
    if (!configured) { setRows([]); setLoading(false); return false; }
    setLoading(true);
    try {
      const { data, error } = await createSupabaseBrowserClient().from("chart_of_accounts").select("*").order("code");
      if (error) throw error;
      setRows(data ?? []);
      setNotice((current) => (current?.type === "err" ? null : current));
      return true;
    } catch (error) {
      setRows([]);
      setNotice({ type: "err", text: getErrorText(error, "Không tải được hệ thống tài khoản") });
      return false;
    } finally { setLoading(false); }
  }, [configured]);
  useEffect(() => { void loadData(); }, [loadData]);

  const resetForm = () => {
    setDialogOpen(false); setEditingId(null); setCode(""); setName("");
    setAccountGroup("ASSET"); setNormalSide("DEBIT"); setParentCode("");
    setIsDetail(true); setTrackPartner(false); setIsActive(true);
  };
  const openEdit = useCallback((row: AccountRow) => {
    setEditingId(row.id); setCode(row.code); setName(row.name);
    setAccountGroup(row.account_group); setNormalSide(row.normal_side);
    setParentCode(row.parent_code ?? ""); setIsDetail(row.is_detail);
    setTrackPartner(row.track_partner); setIsActive(row.is_active); setDialogOpen(true);
  }, []);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingId ? !canEdit : !canCreate) return;
    setSaving(true); setNotice(null);
    try {
      const normalizedCode = requiredText(code, "Số tài khoản");
      const normalizedName = requiredText(name, "Tên tài khoản");
      const parentValue = parentCode.trim();
      if (parentValue && !rows.some((row) => row.code === parentValue)) throw new Error("Tài khoản cha không tồn tại.");
      if (parentValue && editingId && rows.find((row) => row.id === editingId)?.code === parentValue) throw new Error("Tài khoản không thể là tài khoản cha của chính nó.");
      const values = {
        code: normalizedCode, name: normalizedName, account_group: accountGroup,
        normal_side: normalSide, parent_code: parentValue || null,
        is_detail: isDetail, track_partner: trackPartner, is_active: isActive,
      };
      const supabase = createSupabaseBrowserClient();
      if (editingId) {
        const { data, error } = await supabase
          .from("chart_of_accounts")
          .update(values)
          .eq("id", editingId)
          .select("code")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Không tìm thấy tài khoản kế toán cần cập nhật.");
      } else {
        const { error } = await supabase.from("chart_of_accounts").insert(values);
        if (error) throw error;
      }
      const wasEditing = Boolean(editingId); resetForm();
      if (await loadData()) setNotice({ type: "ok", text: `Đã ${wasEditing ? "cập nhật" : "thêm"} tài khoản ${normalizedCode}.` });
    } catch (error) { setNotice({ type: "err", text: getErrorText(error, "Không lưu được tài khoản kế toán") }); }
    finally { setSaving(false); }
  };
  const toggleActive = useCallback(async (row: AccountRow) => {
    if (!canEdit) return;
    setNotice(null);
    try {
      const { data, error } = await createSupabaseBrowserClient()
        .from("chart_of_accounts")
        .update({ is_active: !row.is_active })
        .eq("id", row.id)
        .select("code")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Không tìm thấy tài khoản kế toán cần đổi trạng thái.");
      if (await loadData()) setNotice({ type: "ok", text: `Đã ${row.is_active ? "tắt" : "bật"} tài khoản ${row.code}.` });
    } catch (error) { setNotice({ type: "err", text: getErrorText(error, "Không đổi được trạng thái tài khoản") }); }
  }, [canEdit, loadData]);
  const columns = useMemo<ColumnDef<AccountRow, unknown>[]>(() => [
    { accessorKey: "code", header: "Số tài khoản" },
    { accessorKey: "name", header: "Tên tài khoản" },
    { accessorKey: "account_group", header: "Nhóm" },
    { accessorKey: "normal_side", header: "Bên dư chuẩn" },
    { accessorKey: "parent_code", header: "Tài khoản cha" },
    { accessorKey: "is_detail", header: "Chi tiết", cell: ({ getValue }) => getValue() ? "Có" : "Không" },
    { accessorKey: "track_partner", header: "Theo dõi công nợ", cell: ({ getValue }) => getValue() ? "Có" : "Không" },
    { accessorKey: "is_active", header: "Trạng thái", cell: ({ getValue }) => <StatusBadge status={getValue() ? "ACTIVE" : "INACTIVE"} /> },
    { id: "actions", header: "Thao tác", enableGlobalFilter: false, enableSorting: false, cell: ({ row }) => canEdit ? <div className="flex gap-1"><button type="button" onClick={() => openEdit(row.original)} className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-[11px]"><Pencil className="h-3 w-3" /> Sửa</button><button type="button" onClick={() => void toggleActive(row.original)} className="h-7 rounded border border-slate-200 px-2 text-[11px]">{row.original.is_active ? "Tắt" : "Bật"}</button></div> : "—" },
  ], [canEdit, openEdit, toggleActive]);
  const parentOptions = rows.filter((row) => row.id !== editingId).map((row) => ({ value: row.code, label: `${row.code} — ${row.name}` }));

  return (
    <MasterDataShell title="2.4 Hệ thống tài khoản kế toán" subtitle="Dữ liệu trực tiếp từ public.chart_of_accounts" rows={rows} columns={columns} loading={loading} notice={notice} configured={configured} canCreate={canCreate} canExport={hasPermission("master.export")} onRefresh={loadData} onCreate={() => { resetForm(); setDialogOpen(true); }}>
      {dialogOpen && <MasterFormDialog title={editingId ? "Sửa tài khoản kế toán" : "Thêm tài khoản kế toán"} saving={saving} notice={notice} onClose={resetForm} onSubmit={(event) => void submit(event)}>
        <TextField label="Số tài khoản" required value={code} onChange={setCode} maxLength={20} />
        <TextField label="Tên tài khoản" required value={name} onChange={setName} maxLength={200} />
        <SelectField label="Nhóm tài khoản" required value={accountGroup} onChange={setAccountGroup} options={ACCOUNT_GROUPS.map(([value, label]) => ({ value, label }))} />
        <SelectField label="Bên dư chuẩn" required value={normalSide} onChange={setNormalSide} options={NORMAL_SIDES.map(([value, label]) => ({ value, label }))} />
        <SelectField label="Tài khoản cha" value={parentCode} onChange={setParentCode} options={parentOptions} />
        <CheckboxField label="Là tài khoản chi tiết" checked={isDetail} onChange={setIsDetail} />
        <CheckboxField label="Theo dõi công nợ theo đối tác" checked={trackPartner} onChange={setTrackPartner} />
        <CheckboxField label="Đang hoạt động" checked={isActive} onChange={setIsActive} />
      </MasterFormDialog>}
    </MasterDataShell>
  );
}

export function BankAccountsManagementView() {
  const { configured, hasPermission } = useAuth();
  const [rows, setRows] = useState<BankRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState<BankRow["account_type"]>("CASH");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [currency, setCurrency] = useState("VND");
  const [glAccountCode, setGlAccountCode] = useState("");
  const [branchId, setBranchId] = useState("");
  const [isActive, setIsActive] = useState(true);
  const canCreate = hasPermission("master.create");
  const canEdit = hasPermission("master.edit");

  const loadData = useCallback(async () => {
    if (!configured) { setRows([]); setBranches([]); setAccounts([]); setLoading(false); return false; }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const [bankResult, branchResult, accountResult] = await Promise.all([
        supabase.from("bank_accounts").select("*").order("code"),
        supabase.from("branches").select("id, code, name").order("code"),
        supabase.from("chart_of_accounts").select("*").order("code"),
      ]);
      if (bankResult.error) throw new Error(`Quỹ/ngân hàng: ${bankResult.error.message}`);
      if (branchResult.error) throw new Error(`Chi nhánh: ${branchResult.error.message}`);
      if (accountResult.error) throw new Error(`Tài khoản kế toán: ${accountResult.error.message}`);
      setRows(bankResult.data ?? []);
      setBranches(branchResult.data ?? []);
      setAccounts(accountResult.data ?? []);
      setNotice((current) => (current?.type === "err" ? null : current));
      return true;
    } catch (error) {
      setRows([]); setBranches([]); setAccounts([]);
      setNotice({ type: "err", text: getErrorText(error, "Không tải được danh mục quỹ/ngân hàng") });
      return false;
    } finally { setLoading(false); }
  }, [configured]);
  useEffect(() => { void loadData(); }, [loadData]);

  const resetForm = () => {
    setDialogOpen(false); setEditingId(null); setCode(""); setName("");
    setAccountType("CASH"); setBankName(""); setAccountNumber("");
    setCurrency("VND"); setGlAccountCode(""); setBranchId(""); setIsActive(true);
  };
  const openEdit = useCallback((row: BankRow) => {
    setEditingId(row.id); setCode(row.code); setName(row.name);
    setAccountType(row.account_type); setBankName(row.bank_name ?? "");
    setAccountNumber(row.account_number ?? ""); setCurrency(row.currency);
    setGlAccountCode(row.gl_account_code); setBranchId(row.branch_id);
    setIsActive(row.is_active); setDialogOpen(true);
  }, []);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingId ? !canEdit : !canCreate) return;
    setSaving(true); setNotice(null);
    try {
      const normalizedCode = requiredText(code, "Mã quỹ/ngân hàng").toUpperCase();
      const normalizedName = requiredText(name, "Tên quỹ/ngân hàng");
      const branchValue = branchId.trim();
      const accountValue = glAccountCode.trim();
      if (!branchValue || !branches.some((branch) => branch.id === branchValue)) {
        throw new Error("Vui lòng chọn chi nhánh hợp lệ.");
      }
      if (!accountValue || !accounts.some((account) => account.code === accountValue)) {
        throw new Error("Vui lòng chọn tài khoản kế toán hợp lệ.");
      }
      const normalizedCurrency = requiredText(currency, "Mã tiền tệ").toUpperCase();
      if (!/^[A-Z]{3}$/.test(normalizedCurrency)) throw new Error("Mã tiền tệ phải gồm đúng 3 chữ cái.");
      const values = {
        code: normalizedCode,
        name: normalizedName,
        account_type: accountType,
        bank_name: optionalText(bankName),
        account_number: optionalText(accountNumber),
        currency: normalizedCurrency,
        gl_account_code: accountValue,
        branch_id: branchValue,
        is_active: isActive,
      };
      const supabase = createSupabaseBrowserClient();
      if (editingId) {
        const { data, error } = await supabase
          .from("bank_accounts")
          .update(values)
          .eq("id", editingId)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Không tìm thấy tài khoản quỹ/ngân hàng cần cập nhật.");
      } else {
        const { error } = await supabase.from("bank_accounts").insert(values);
        if (error) throw error;
      }
      const wasEditing = Boolean(editingId); resetForm();
      if (await loadData()) setNotice({ type: "ok", text: `Đã ${wasEditing ? "cập nhật" : "thêm"} tài khoản ${normalizedCode}.` });
    } catch (error) { setNotice({ type: "err", text: getErrorText(error, "Không lưu được quỹ/ngân hàng") }); }
    finally { setSaving(false); }
  };
  const toggleActive = useCallback(async (row: BankRow) => {
    if (!canEdit) return;
    setNotice(null);
    try {
      const { data, error } = await createSupabaseBrowserClient()
        .from("bank_accounts")
        .update({ is_active: !row.is_active })
        .eq("id", row.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Không tìm thấy tài khoản quỹ/ngân hàng cần đổi trạng thái.");
      if (await loadData()) setNotice({ type: "ok", text: `Đã ${row.is_active ? "tắt" : "bật"} tài khoản ${row.code}.` });
    } catch (error) { setNotice({ type: "err", text: getErrorText(error, "Không đổi được trạng thái tài khoản") }); }
  }, [canEdit, loadData]);
  const branchName = useCallback((id: string) => {
    const branch = branches.find((entry) => entry.id === id);
    return branch ? `${branch.code} — ${branch.name}` : id;
  }, [branches]);
  const columns = useMemo<ColumnDef<BankRow, unknown>[]>(() => [
    { accessorKey: "code", header: "Mã quỹ/NH" },
    { accessorKey: "name", header: "Tên quỹ / tài khoản" },
    { accessorKey: "account_type", header: "Loại" },
    { accessorKey: "bank_name", header: "Ngân hàng" },
    { accessorKey: "account_number", header: "Số tài khoản" },
    { accessorKey: "gl_account_code", header: "TK kế toán" },
    { accessorKey: "currency", header: "Tiền tệ" },
    { id: "branch", header: "Chi nhánh", accessorFn: (row) => branchName(row.branch_id) },
    { accessorKey: "is_active", header: "Trạng thái", cell: ({ getValue }) => <StatusBadge status={getValue() ? "ACTIVE" : "INACTIVE"} /> },
    { id: "actions", header: "Thao tác", enableGlobalFilter: false, enableSorting: false, cell: ({ row }) => canEdit ? <div className="flex gap-1"><button type="button" onClick={() => openEdit(row.original)} className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-[11px]"><Pencil className="h-3 w-3" /> Sửa</button><button type="button" onClick={() => void toggleActive(row.original)} className="h-7 rounded border border-slate-200 px-2 text-[11px]">{row.original.is_active ? "Tắt" : "Bật"}</button></div> : "—" },
  ], [canEdit, branches, branchName, openEdit, toggleActive]);

  return (
    <MasterDataShell title="2.5 Quỹ tiền mặt / Tài khoản ngân hàng" subtitle="Dữ liệu trực tiếp từ public.bank_accounts" rows={rows} columns={columns} loading={loading} notice={notice} configured={configured} canCreate={canCreate} canExport={hasPermission("master.export")} onRefresh={loadData} onCreate={() => { resetForm(); setBranchId(branches[0]?.id ?? ""); setGlAccountCode(accounts[0]?.code ?? ""); setDialogOpen(true); }}>
      {dialogOpen && <MasterFormDialog title={editingId ? "Sửa quỹ / tài khoản ngân hàng" : "Thêm quỹ / tài khoản ngân hàng"} saving={saving} notice={notice} onClose={resetForm} onSubmit={(event) => void submit(event)}>
        <TextField label="Mã quỹ/ngân hàng" required value={code} onChange={setCode} maxLength={30} />
        <TextField label="Tên quỹ/tài khoản" required value={name} onChange={setName} maxLength={150} />
        <SelectField label="Loại tài khoản" required value={accountType} onChange={setAccountType} options={BANK_TYPES.map(([value, label]) => ({ value, label }))} />
        <SelectField label="Chi nhánh" required value={branchId} onChange={setBranchId} options={branches.map((branch) => ({ value: branch.id, label: `${branch.code} — ${branch.name}` }))} />
        <SelectField label="Tài khoản kế toán" required value={glAccountCode} onChange={setGlAccountCode} options={accounts.map((account) => ({ value: account.code, label: `${account.code} — ${account.name}` }))} />
        <TextField label="Ngân hàng" value={bankName} onChange={setBankName} maxLength={150} />
        <TextField label="Số tài khoản" value={accountNumber} onChange={setAccountNumber} maxLength={60} />
        <TextField label="Mã tiền tệ" required value={currency} onChange={setCurrency} maxLength={3} />
        <CheckboxField label="Đang hoạt động" checked={isActive} onChange={setIsActive} />
      </MasterFormDialog>}
    </MasterDataShell>
  );
}
