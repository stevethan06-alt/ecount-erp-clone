import type { DocStatus } from "@/types/erp";

const vndFormatter = new Intl.NumberFormat("vi-VN", {
  style: "decimal",
  maximumFractionDigits: 0,
});

const qtyFormatter = new Intl.NumberFormat("vi-VN", {
  style: "decimal",
  maximumFractionDigits: 2,
});

export function formatCurrency(value: number): string {
  return vndFormatter.format(value);
}

export function formatQty(value: number): string {
  return qtyFormatter.format(value);
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("vi-VN");
}

export function getStatusBadgeMeta(status: DocStatus | string): {
  label: string;
  className: string;
} {
  switch (status) {
    case "DRAFT":
      return {
        label: "DRAFT",
        className: "bg-slate-100 text-slate-700 border-slate-200",
      };
    case "APPROVED":
      return {
        label: "APPROVED",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "CANCELLED":
      return {
        label: "CANCELLED",
        className: "bg-rose-50 text-rose-700 border-rose-200 line-through",
      };
    case "PENDING":
      return {
        label: "PENDING",
        className: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "SUBMITTED":
      return {
        label: "Chờ duyệt",
        className: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "REJECTED":
      return {
        label: "REJECTED",
        className: "bg-rose-50 text-rose-700 border-rose-200",
      };
    case "ACTIVE":
      return {
        label: "Đang hoạt động",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "INACTIVE":
      return {
        label: "Chưa kích hoạt",
        className: "bg-slate-100 text-slate-600 border-slate-300",
      };
    default:
      return {
        label: status,
        className: "bg-slate-100 text-slate-600 border-slate-200",
      };
  }
}
