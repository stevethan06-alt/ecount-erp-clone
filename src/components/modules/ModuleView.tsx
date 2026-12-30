"use client";

import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Layers,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { ErpEntryGrid } from "@/components/data-grid/ErpEntryGrid";
import {
  AccountingReportsView,
  JournalEntriesView,
} from "@/components/modules/AccountingViews";
import { AuditLogLiveView } from "@/components/modules/AuditLogLiveView";
import { BomManagementView } from "@/components/modules/BomManagementView";
import { BranchesAdminView } from "@/components/modules/BranchesAdminView";
import { JournalEntryForm } from "@/components/modules/JournalEntryForm";
import { InternalApprovalsView } from "@/components/modules/InternalApprovalsView";
import { ProductionOrderManagementView } from "@/components/modules/ProductionOrderManagementView";
import {
  CommercialDocumentLinksView,
  CommercialDocumentsView,
} from "@/components/modules/CommercialDocumentsView";
import { RbacAdminView } from "@/components/modules/RbacAdminView";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  MOCK_ACCOUNTS,
  MOCK_AUDIT_LOGS,
  MOCK_BANKS,
  MOCK_BRANCHES,
  MOCK_INV_DOCS,
  MOCK_ITEMS,
  MOCK_PARTNER_BALANCES,
  MOCK_PARTNERS,
  MOCK_STOCK_BALANCE,
  MOCK_WAREHOUSES,
} from "@/data/mockData";
import { formatCurrency, formatQty } from "@/lib/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  Account,
  AuditLogRow,
  BankAccount,
  Branch,
  InventoryDocRow,
  Item,
  Partner,
  StockBalanceRow,
  TabKey,
  Warehouse,
} from "@/types/erp";

const branchColumns: ColumnDef<Branch, unknown>[] = [
  { accessorKey: "code", header: "Mã CN" },
  { accessorKey: "name", header: "Tên chi nhánh" },
  { accessorKey: "taxCode", header: "Mã số thuế" },
  { accessorKey: "address", header: "Địa chỉ" },
  {
    accessorKey: "isActive",
    header: "Trạng thái",
    cell: ({ getValue }) => (
      <StatusBadge status={getValue() ? "ACTIVE" : "INACTIVE"} />
    ),
  },
];

const itemColumns: ColumnDef<Item, unknown>[] = [
  { accessorKey: "code", header: "Mã hàng" },
  { accessorKey: "name", header: "Tên hàng hóa" },
  { accessorKey: "spec", header: "Quy cách" },
  { accessorKey: "itemType", header: "Loại" },
  { accessorKey: "unit", header: "ĐVT" },
  {
    accessorKey: "purchasePrice",
    header: "Giá mua chuẩn",
    cell: ({ getValue }) => (
      <span className="tabular-nums">{formatCurrency(Number(getValue()))}</span>
    ),
  },
  {
    accessorKey: "salePrice",
    header: "Giá bán chuẩn",
    cell: ({ getValue }) => (
      <span className="tabular-nums">{formatCurrency(Number(getValue()))}</span>
    ),
  },
  {
    accessorKey: "vatRate",
    header: "VAT %",
    cell: ({ getValue }) => `${Number(getValue())}%`,
  },
  { accessorKey: "safetyStock", header: "Tồn an toàn" },
];

const warehouseColumns: ColumnDef<Warehouse, unknown>[] = [
  { accessorKey: "code", header: "Mã kho" },
  { accessorKey: "name", header: "Tên kho" },
  { accessorKey: "branchCode", header: "Chi nhánh" },
  { accessorKey: "whType", header: "Loại kho" },
  {
    accessorKey: "isActive",
    header: "Trạng thái",
    cell: ({ getValue }) => (
      <StatusBadge status={getValue() ? "ACTIVE" : "INACTIVE"} />
    ),
  },
];

const partnerColumns: ColumnDef<Partner, unknown>[] = [
  { accessorKey: "code", header: "Mã đối tượng" },
  { accessorKey: "name", header: "Tên KH / NCC" },
  { accessorKey: "partnerType", header: "Loại" },
  { accessorKey: "taxCode", header: "MST" },
  { accessorKey: "phone", header: "Điện thoại" },
  { accessorKey: "contactPerson", header: "Liên hệ" },
  { accessorKey: "paymentTermDays", header: "Hạn TT (ngày)" },
  {
    accessorKey: "creditLimit",
    header: "Hạn mức nợ",
    cell: ({ getValue }) => (
      <span className="tabular-nums">{formatCurrency(Number(getValue()))}</span>
    ),
  },
];

const accountColumns: ColumnDef<Account, unknown>[] = [
  { accessorKey: "code", header: "Số TK" },
  { accessorKey: "name", header: "Tên tài khoản" },
  { accessorKey: "group", header: "Nhóm" },
  { accessorKey: "normalSide", header: "Bên dư chuẩn" },
  {
    accessorKey: "trackPartner",
    header: "Theo dõi công nợ",
    cell: ({ getValue }) => (getValue() ? "Có" : "Không"),
  },
];

const bankColumns: ColumnDef<BankAccount, unknown>[] = [
  { accessorKey: "code", header: "Mã quỹ/NH" },
  { accessorKey: "name", header: "Tên quỹ / Tài khoản" },
  { accessorKey: "accountType", header: "Loại" },
  { accessorKey: "bankName", header: "Ngân hàng" },
  { accessorKey: "accountNumber", header: "Số tài khoản" },
  { accessorKey: "glAccountCode", header: "TK Kế toán" },
  { accessorKey: "currency", header: "Tiền tệ" },
];

const stockColumns: ColumnDef<StockBalanceRow, unknown>[] = [
  { accessorKey: "warehouseCode", header: "Mã kho" },
  { accessorKey: "warehouseName", header: "Tên kho" },
  { accessorKey: "itemCode", header: "Mã hàng" },
  { accessorKey: "itemName", header: "Tên hàng hóa" },
  { accessorKey: "unit", header: "ĐVT" },
  {
    accessorKey: "qtyOnHand",
    header: "Tồn kho (từ ledger)",
    cell: ({ getValue }) => (
      <strong className="tabular-nums text-blue-700">
        {formatQty(Number(getValue()))}
      </strong>
    ),
  },
  {
    accessorKey: "avgUnitCost",
    header: "Đơn giá TB",
    cell: ({ getValue }) => (
      <span className="tabular-nums">{formatCurrency(Number(getValue()))}</span>
    ),
  },
  {
    accessorKey: "stockValue",
    header: "Giá trị tồn",
    cell: ({ getValue }) => (
      <span className="tabular-nums font-medium">
        {formatCurrency(Number(getValue()))}
      </span>
    ),
  },
  { accessorKey: "lastTxnDate", header: "GD gần nhất" },
];

const invDocColumns: ColumnDef<InventoryDocRow, unknown>[] = [
  { accessorKey: "docNo", header: "Số phiếu" },
  { accessorKey: "docDate", header: "Ngày" },
  { accessorKey: "docType", header: "Loại" },
  { accessorKey: "warehouseCode", header: "Kho nguồn" },
  { accessorKey: "toWarehouseCode", header: "Kho đích" },
  { accessorKey: "totalQty", header: "Tổng SL" },
  {
    accessorKey: "totalAmount",
    header: "Giá trị",
    cell: ({ getValue }) => (
      <span className="tabular-nums">{formatCurrency(Number(getValue()))}</span>
    ),
  },
  {
    accessorKey: "status",
    header: "Trạng thái",
    cell: ({ getValue }) => <StatusBadge status={String(getValue())} />,
  },
  { accessorKey: "note", header: "Ghi chú" },
];

const auditColumns: ColumnDef<AuditLogRow, unknown>[] = [
  { accessorKey: "id", header: "ID" },
  { accessorKey: "createdAt", header: "Thời gian" },
  { accessorKey: "actor", header: "Người thao tác" },
  { accessorKey: "action", header: "Hành động" },
  { accessorKey: "entityType", header: "Bảng" },
  { accessorKey: "entityCode", header: "Mã đối tượng" },
  { accessorKey: "detail", header: "Chi tiết" },
];

function DashboardView({ onOpenTab }: { onOpenTab: (k: TabKey) => void }) {
  const { configured, hasPermission, profile } = useAuth();
  const canViewApprovals = hasPermission("groupware.view");
  const [pendingApprovals, setPendingApprovals] = React.useState<number | null>(null);
  const [approvalCountError, setApprovalCountError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!configured || !canViewApprovals) {
      setPendingApprovals(null);
      setApprovalCountError(null);
      return;
    }

    let active = true;
    const supabase = createSupabaseBrowserClient();
    let query = supabase
      .from("approval_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "SUBMITTED");
    if (profile?.branchId && profile.roleCode !== "ADMIN") {
      query = query.eq("branch_id", profile.branchId);
    }

    void query.then(({ count, error }) => {
      if (!active) return;
      setPendingApprovals(error ? null : count ?? 0);
      setApprovalCountError(error?.message ?? null);
    });

    return () => {
      active = false;
    };
  }, [configured, canViewApprovals, profile?.branchId, profile?.roleCode]);

  const totalStockValue = MOCK_STOCK_BALANCE.reduce((s, r) => s + r.stockValue, 0);
  const totalReceivable = MOCK_PARTNER_BALANCES.filter((p) => p.netBalance > 0).reduce(
    (s, r) => s + r.netBalance,
    0
  );
  const totalPayable = MOCK_PARTNER_BALANCES.filter((p) => p.netBalance < 0).reduce(
    (s, r) => s + Math.abs(r.netBalance),
    0
  );
  return (
    <div className="min-w-0 space-y-3 overflow-y-auto p-1">
      {/* Banner KPI */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">
            Giá trị tồn kho (từ stock_ledger)
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-slate-800">
            {formatCurrency(totalStockValue)} đ
          </div>
          <button
            type="button"
            onClick={() => onOpenTab("inv-balance")}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline"
          >
            Xem tồn kho động <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">
            Phải thu khách hàng (TK 131)
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-emerald-700">
            {formatCurrency(totalReceivable)} đ
          </div>
          <button
            type="button"
            onClick={() => onOpenTab("acc-debts")}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline"
          >
            Xem công nợ động <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">
            Phải trả nhà cung cấp (TK 331)
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-rose-700">
            {formatCurrency(totalPayable)} đ
          </div>
          <button
            type="button"
            onClick={() => onOpenTab("acc-debts")}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline"
          >
            Đối chiếu NCC <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">
            Chứng từ chờ phê duyệt
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-amber-700">
            {pendingApprovals === null ? "—" : `${pendingApprovals} hồ sơ`}
          </div>
          {approvalCountError ? (
            <p className="mt-2 text-[10px] text-rose-600">{approvalCountError}</p>
          ) : canViewApprovals ? (
            <button
              type="button"
              onClick={() => onOpenTab("gw-approvals")}
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline"
            >
              Mở luồng phê duyệt <ArrowRight className="h-3 w-3" />
            </button>
          ) : (
            <p className="mt-2 text-[10px] text-slate-400">Không có quyền xem</p>
          )}
        </div>
      </div>

      {/* Quy tắc cốt lõi AGENTS.md */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Kiến trúc bảo vệ dữ liệu cốt lõi (AGENTS.md)
          </div>
          <ul className="space-y-1.5 text-xs text-slate-700">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>
                <strong>Sổ kho bất biến:</strong> Mọi biến động đi qua <code>stock_ledger</code>, cấm UPDATE/DELETE trực tiếp bằng trigger PostgreSQL.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>
                <strong>Kế toán kép cân bằng:</strong> Constraint trigger deferred khóa cứng <code>SUM(debit) = SUM(credit)</code> trên <code>journal_lines</code>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>
                <strong>Vòng đời chứng từ:</strong> <code>DRAFT</code> → <code>APPROVED</code> (transaction) → <code>CANCELLED</code> (bút toán đảo, không xóa cứng).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>
                <strong>Truy vết liên kết:</strong> Mọi luồng kế thừa ghi nhận tại <code>document_links</code>.
              </span>
            </li>
          </ul>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Layers className="h-4 w-4 text-blue-600" />
            Lối tắt thao tác nhanh
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { key: "inv-slip-new" as TabKey, label: "Lập phiếu kho (Grid)" },
              { key: "trade-quote" as TabKey, label: "Lập báo giá / Đơn hàng" },
              { key: "acc-journal-new" as TabKey, label: "Lập bút toán Nợ/Có" },
              { key: "trade-links" as TabKey, label: "Truy vết Document Links" },
              { key: "md-items" as TabKey, label: "Danh mục hàng hóa" },
              { key: "sys-audit" as TabKey, label: "Audit Log hệ thống" },
            ].map((shortcut) => (
              <button
                key={shortcut.key}
                type="button"
                onClick={() => onOpenTab(shortcut.key)}
                className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
              >
                <span className="truncate">{shortcut.label}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Trạng thái Supabase */}
      <div className="flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>
          Đã kết nối Supabase Auth &amp; RBAC (project <code>ecount-erp</code>). Các bảng danh mục/chứng từ đang hiển thị dữ liệu mẫu để test UI; phân hệ <strong>Hệ thống &amp; Phân quyền → Vai trò &amp; Quyền</strong> đã chạy CRUD thật trên Supabase và thực thi RLS trực tiếp ở PostgreSQL.
        </span>
      </div>
    </div>
  );
}

function PlaceholderPanel({
  title,
  description,
  schemaHint,
}: {
  title: string;
  description: string;
  schemaHint: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center rounded border border-slate-300 bg-white p-6 text-center shadow-sm">
      <GitBranch className="mb-2 h-8 w-8 text-blue-600" />
      <h2 className="text-sm font-bold text-[#1e3a5f]">{title}</h2>
      <p className="mt-1 max-w-md text-xs text-slate-600">{description}</p>
      <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-700">
        Bảng DB đã sẵn sàng: {schemaHint}
      </div>
    </div>
  );
}

const TAB_MODULE_MAP: Partial<Record<TabKey, string>> = {
  "sys-branches": "system",
  "sys-rbac": "system",
  "sys-audit": "system",
  "md-items": "master",
  "md-warehouses": "master",
  "md-partners": "master",
  "md-coa": "master",
  "md-banks": "master",
  "inv-slip-new": "inventory",
  "inv-slips": "inventory",
  "inv-balance": "inventory",
  "inv-bom": "inventory",
  "inv-prod": "inventory",
  "trade-quote": "trade",
  "trade-orders": "trade",
  "trade-invoices": "trade",
  "trade-links": "trade",
  "acc-journal-new": "accounting",
  "acc-journals": "accounting",
  "acc-debts": "accounting",
  "acc-assets": "accounting",
  "acc-reports": "accounting",
  "gw-approvals": "groupware",
  "gw-board": "groupware",
  "gw-calendar": "groupware",
};

export function ModuleView({
  tabKey,
  onOpenTab,
}: {
  tabKey: TabKey;
  onOpenTab: (k: TabKey) => void;
}) {
  const { hasPermission } = useAuth();
  const mod = TAB_MODULE_MAP[tabKey];

  if (mod && !hasPermission(`${mod}.view`)) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded border border-slate-300 bg-white p-6 text-center shadow-sm">
        <Lock className="mb-2 h-8 w-8 text-rose-500" />
        <h2 className="text-sm font-bold text-slate-800">Không có quyền truy cập</h2>
        <p className="mt-1 max-w-md text-xs text-slate-500">
          Vai trò hiện tại của bạn không có quyền <code>{mod}.view</code>. Liên hệ Admin để được cấp quyền tại phân hệ Hệ thống &amp; Phân quyền.
        </p>
      </div>
    );
  }

  switch (tabKey) {
    case "dashboard":
      return <DashboardView onOpenTab={onOpenTab} />;

    case "sys-branches":
      return <BranchesAdminView />;
    case "sys-rbac":
      return <RbacAdminView />;
    case "sys-audit":
      return <AuditLogLiveView />;

    case "md-items":
      return (
        <ErpDataTable
          title="2.1 Danh mục Hàng hóa / Vật tư / Thành phẩm"
          subtitle="Không lưu cột tồn kho tĩnh tại đây — tồn kho tính động từ stock_ledger"
          data={MOCK_ITEMS}
          columns={itemColumns}
          exportFileName="danh-muc-hang-hoa"
          canExport={hasPermission("master.export")}
        />
      );
    case "md-warehouses":
      return (
        <ErpDataTable
          title="2.2 Danh mục Kho hàng"
          data={MOCK_WAREHOUSES}
          columns={warehouseColumns}
          exportFileName="danh-muc-kho"
          canExport={hasPermission("master.export")}
        />
      );
    case "md-partners":
      return (
        <ErpDataTable
          title="2.3 Danh mục Khách hàng / Nhà cung cấp"
          subtitle="Không lưu cột công nợ tĩnh — công nợ tính động từ journal_lines"
          data={MOCK_PARTNERS}
          columns={partnerColumns}
          exportFileName="khach-hang-ncc"
          canExport={hasPermission("master.export")}
        />
      );
    case "md-coa":
      return (
        <ErpDataTable
          title="2.4 Hệ thống tài khoản kế toán"
          data={MOCK_ACCOUNTS}
          columns={accountColumns}
          exportFileName="he-thong-tai-khoan"
          canExport={hasPermission("master.export")}
        />
      );
    case "md-banks":
      return (
        <ErpDataTable
          title="2.5 Quỹ tiền mặt / Tài khoản ngân hàng"
          data={MOCK_BANKS}
          columns={bankColumns}
          exportFileName="quy-ngan-hang"
          canExport={hasPermission("master.export")}
        />
      );

    case "inv-slip-new":
      return (
        <ErpEntryGrid
          title="3.1 Lập phiếu kho (Nhập / Xuất / Chuyển / Kiểm kê)"
          docPrefix="PN"
          priceMode="purchase"
          canCreate={hasPermission("inventory.create")}
          canApprove={hasPermission("inventory.approve")}
          headerExtra={
            <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
              Kho thao tác
              <select className="h-7 rounded border border-slate-300 bg-white px-2 text-xs">
                {MOCK_WAREHOUSES.map((w) => (
                  <option key={w.id} value={w.code}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </label>
          }
        />
      );
    case "inv-slips":
      return (
        <ErpDataTable
          title="3.2 Danh sách chứng từ kho"
          subtitle="Vòng đời: DRAFT → APPROVED (ghi stock_ledger) → CANCELLED (bút toán đảo)"
          data={MOCK_INV_DOCS}
          columns={invDocColumns}
          exportFileName="chung-tu-kho"
          canExport={hasPermission("inventory.export")}
        />
      );
    case "inv-balance":
      return (
        <ErpDataTable
          title="3.3 Tồn kho tức thời (view v_stock_balance)"
          subtitle="Tổng hợp trực tiếp SUM(qty_in - qty_out) từ bảng bất biến stock_ledger"
          data={MOCK_STOCK_BALANCE}
          columns={stockColumns}
          exportFileName="ton-kho-tuc-thoi"
          canExport={hasPermission("inventory.export")}
        />
      );
    case "inv-bom":
      return <BomManagementView />;
    case "inv-prod":
      return <ProductionOrderManagementView />;

    case "trade-quote":
      return <CommercialDocumentsView mode="entry" />;
    case "trade-orders":
      return <CommercialDocumentsView mode="orders" />;
    case "trade-invoices":
      return <CommercialDocumentsView mode="fulfillment" />;
    case "trade-links":
      return <CommercialDocumentLinksView />;

    case "acc-journal-new":
      return <JournalEntryForm />;
    case "acc-journals":
      return <JournalEntriesView />;
    case "acc-debts":
      return <AccountingReportsView initialView="partners" />;
    case "acc-assets":
      return (
        <PlaceholderPanel
          title="5.4 Tài sản cố định (TSCĐ)"
          description="Quản lý nguyên giá, thời gian khấu hao và kết chuyển bút toán khấu hao hàng tháng sang journal_entries."
          schemaHint="fixed_assets, journal_entries"
        />
      );
    case "acc-reports":
      return <AccountingReportsView initialView="accounts" />;

    case "gw-approvals":
      return <InternalApprovalsView />;
    case "gw-board":
      return (
        <PlaceholderPanel
          title="7.2 Bảng tin nội bộ"
          description="Đăng tải thông báo công ty, ghim bài viết quan trọng theo chi nhánh."
          schemaHint="announcements"
        />
      );
    case "gw-calendar":
      return (
        <PlaceholderPanel
          title="7.3 Lịch công ty"
          description="Quản lý lịch họp, lịch giao hàng và sự kiện dùng chung."
          schemaHint="calendar_events"
        />
      );
  }
}
