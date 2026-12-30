import type { ModuleId } from "@/types/erp";

export type PermissionAction =
  | "view"
  | "create"
  | "edit"
  | "delete"
  | "approve"
  | "export";

export const PERMISSION_ACTIONS: { key: PermissionAction; label: string }[] = [
  { key: "view", label: "Xem" },
  { key: "create", label: "Thêm" },
  { key: "edit", label: "Sửa" },
  { key: "delete", label: "Xóa/Hủy" },
  { key: "approve", label: "Duyệt" },
  { key: "export", label: "Xuất Excel" },
];

export const PERMISSION_MODULES: { id: ModuleId; label: string }[] = [
  { id: "system", label: "1. Hệ thống & Phân quyền" },
  { id: "master", label: "2. Danh mục nền" },
  { id: "inventory", label: "3. Kho & Sản xuất" },
  { id: "trade", label: "4. Mua hàng & Bán hàng" },
  { id: "accounting", label: "5. Kế toán kép & Công nợ" },
  { id: "groupware", label: "7. Groupware & Phê duyệt" },
];

export function permCode(module: ModuleId, action: PermissionAction): string {
  return `${module}.${action}`;
}
