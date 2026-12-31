"use client";

import React from "react";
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
import { WarehouseManagementView } from "@/components/modules/WarehouseManagementView";
import {
  InventoryDocumentsView,
  StockBalanceLiveView,
  type InventoryTransferStepPrefill,
} from "@/components/modules/InventoryDocumentsLiveViews";
import {
  BankAccountsManagementView,
  ChartOfAccountsManagementView,
  ItemManagementView,
  PartnerManagementView,
} from "@/components/modules/MasterDataLiveViews";
import { formatCurrency } from "@/lib/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { TabKey } from "@/types/erp";

function DashboardView({ onOpenTab }: { onOpenTab: (k: TabKey) => void }) {
  const { configured, hasPermission, profile } = useAuth();
  const canViewApprovals = hasPermission("groupware.view");
  const canViewAccounting = hasPermission("accounting.view");
  const canViewInventory = hasPermission("inventory.view");
  const [pendingApprovals, setPendingApprovals] = React.useState<number | null>(null);
  const [approvalCountError, setApprovalCountError] = React.useState<string | null>(null);
  const [stockBalances, setStockBalances] = React.useState<
    { stock_value: number | null }[] | null
  >(null);
  const [stockBalanceError, setStockBalanceError] = React.useState<string | null>(
    null
  );
  const [partnerBalances, setPartnerBalances] = React.useState<
    { net_balance: number | null }[] | null
  >(null);
  const [partnerBalanceError, setPartnerBalanceError] = React.useState<string | null>(
    null
  );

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

  React.useEffect(() => {
    if (!configured || !canViewInventory) {
      setStockBalances(null);
      setStockBalanceError(null);
      return;
    }
    if (!profile) {
      setStockBalances(null);
      setStockBalanceError("Không xác định được hồ sơ tài khoản.");
      return;
    }
    if (!profile.branchId && profile.roleCode !== "ADMIN") {
      setStockBalances(null);
      setStockBalanceError("Tài khoản chưa được gán chi nhánh.");
      return;
    }

    let active = true;
    const supabase = createSupabaseBrowserClient();
    let query = supabase.from("v_stock_balance").select("stock_value");
    if (profile.roleCode !== "ADMIN" && profile.branchId) {
      query = query.eq("branch_id", profile.branchId);
    }
    void query.then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setStockBalances(null);
          setStockBalanceError(`Không tải được giá trị tồn kho: ${error.message}`);
          return;
        }
        setStockBalances(data ?? []);
        setStockBalanceError(null);
      });

    return () => {
      active = false;
    };
  }, [configured, canViewInventory, profile?.branchId]);

  React.useEffect(() => {
    if (!configured || !canViewAccounting) {
      setPartnerBalances(null);
      setPartnerBalanceError(null);
      return;
    }
    if (!profile?.branchId) {
      setPartnerBalances(null);
      setPartnerBalanceError("Tài khoản chưa được gán chi nhánh.");
      return;
    }

    let active = true;
    void createSupabaseBrowserClient()
      .from("v_partner_balances")
      .select("net_balance")
      .eq("branch_id", profile.branchId)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setPartnerBalances(null);
          setPartnerBalanceError(`Không tải được số dư công nợ: ${error.message}`);
          return;
        }
        setPartnerBalances(data ?? []);
        setPartnerBalanceError(null);
      });

    return () => {
      active = false;
    };
  }, [configured, canViewAccounting, profile?.branchId]);

  const totalStockValue = (stockBalances ?? []).reduce(
    (sum, row) => sum + Number(row.stock_value ?? 0),
    0
  );
  const totalReceivable = (partnerBalances ?? [])
    .filter((partner) => Number(partner.net_balance) > 0)
    .reduce((sum, partner) => sum + Number(partner.net_balance), 0);
  const totalPayable = (partnerBalances ?? [])
    .filter((partner) => Number(partner.net_balance) < 0)
    .reduce((sum, partner) => sum + Math.abs(Number(partner.net_balance)), 0);
  return (
    <div className="min-w-0 space-y-3 overflow-y-auto p-1">
      {/* Banner KPI */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">
            Giá trị tồn kho (từ stock_ledger)
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-slate-800">
            {stockBalances === null ? "—" : `${formatCurrency(totalStockValue)} đ`}
          </div>
          {stockBalanceError && (
            <p className="mt-1 text-[10px] text-rose-600">{stockBalanceError}</p>
          )}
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
            {partnerBalances === null ? "—" : `${formatCurrency(totalReceivable)} đ`}
          </div>
          {partnerBalanceError && (
            <p className="mt-1 text-[10px] text-rose-600">{partnerBalanceError}</p>
          )}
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
            {partnerBalances === null ? "—" : `${formatCurrency(totalPayable)} đ`}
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
          KPI công nợ và tồn kho đọc dữ liệu thật từ Supabase; các phân hệ đã triển khai dùng dữ liệu trực tiếp theo RLS. Tài sản cố định, bảng tin và lịch vẫn là placeholder.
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
  const [transferPrefill, setTransferPrefill] =
    React.useState<InventoryTransferStepPrefill | null>(null);
  const clearTransferPrefill = React.useCallback(
    () => setTransferPrefill(null),
    []
  );
  const createTransferStep = React.useCallback(
    (prefill: InventoryTransferStepPrefill) => {
      setTransferPrefill(prefill);
      onOpenTab("inv-slip-new");
    },
    [onOpenTab]
  );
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
      return <ItemManagementView />;
    case "md-warehouses":
      return <WarehouseManagementView />;
    case "md-partners":
      return <PartnerManagementView />;
    case "md-coa":
      return <ChartOfAccountsManagementView />;
    case "md-banks":
      return <BankAccountsManagementView />;

    case "inv-slip-new":
      return (
        <ErpEntryGrid
          title="3.1 Lập phiếu kho (Nhập / Xuất / Chuyển / Kiểm kê)"
          docPrefix="PN"
          canCreate={hasPermission("inventory.create")}
          canApprove={hasPermission("inventory.approve")}
          transferPrefill={transferPrefill}
          onTransferPrefillConsumed={clearTransferPrefill}
        />
      );
    case "inv-slips":
      return <InventoryDocumentsView onCreateTransferStep={createTransferStep} />;
    case "inv-balance":
      return <StockBalanceLiveView />;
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
