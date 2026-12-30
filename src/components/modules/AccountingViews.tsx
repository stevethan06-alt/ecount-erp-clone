"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, Eye, Loader2, Plus, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { JournalEntryForm } from "@/components/modules/JournalEntryForm";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatCurrency } from "@/lib/format";
import type { Tables } from "@/types/database.types";

type JournalHeader = Tables<"journal_entries">;
type AccountBalance = Tables<"v_account_balances">;
type PartnerBalance = Tables<"v_partner_balances">;

interface JournalRow {
  id: string;
  entryNo: string;
  entryDate: string;
  entryType: string;
  description: string;
  totalDebit: number;
  totalCredit: number;
  lineCount: number;
  status: JournalHeader["status"];
}

export function JournalEntriesView() {
  const { configured, profile, hasPermission } = useAuth();
  const supabase = useMemo(
    () => (configured ? createSupabaseBrowserClient() : null),
    [configured]
  );
  const [rows, setRows] = useState<JournalRow[]>([]);
  const [entryTypeFilter, setEntryTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [formState, setFormState] = useState<{ entryId: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!supabase || !profile?.branchId) {
        setRows([]);
        setErrorMessage(
          !configured
            ? "Chưa cấu hình kết nối Supabase."
            : "Tài khoản chưa được gán chi nhánh."
        );
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorMessage(null);
      const { data: entries, error: entriesError } = await supabase
        .from("journal_entries")
        .select("*")
        .eq("branch_id", profile.branchId)
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (entriesError) {
        if (active) {
          setErrorMessage(`Không tải được sổ nhật ký: ${entriesError.message}`);
          setLoading(false);
        }
        return;
      }

      const entryIds = (entries ?? []).map((entry) => entry.id);
      let lines: { entry_id: string; debit: number; credit: number }[] = [];
      if (entryIds.length > 0) {
        const { data: lineRows, error: linesError } = await supabase
          .from("journal_lines")
          .select("entry_id, debit, credit")
          .in("entry_id", entryIds);
        if (linesError) {
          if (active) {
            setErrorMessage(`Không tải được dòng sổ nhật ký: ${linesError.message}`);
            setLoading(false);
          }
          return;
        }
        lines = lineRows ?? [];
      }

      if (!active) return;
      const totals = new Map<string, { debit: number; credit: number; count: number }>();
      for (const line of lines) {
        const current = totals.get(line.entry_id) ?? {
          debit: 0,
          credit: 0,
          count: 0,
        };
        current.debit += Number(line.debit);
        current.credit += Number(line.credit);
        current.count += 1;
        totals.set(line.entry_id, current);
      }

      setRows(
        (entries ?? []).map((entry) => {
          const value = totals.get(entry.id);
          return {
            id: entry.id,
            entryNo: entry.entry_no,
            entryDate: entry.entry_date,
            entryType: entry.entry_type,
            description: entry.description,
            totalDebit: value?.debit ?? 0,
            totalCredit: value?.credit ?? 0,
            lineCount: value?.count ?? 0,
            status: entry.status,
          };
        })
      );
      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [configured, profile?.branchId, reloadVersion, supabase]);

  const filteredRows = useMemo(
    () =>
      rows.filter(
        (row) =>
          (!entryTypeFilter || row.entryType === entryTypeFilter) &&
          (!statusFilter || row.status === statusFilter)
      ),
    [entryTypeFilter, rows, statusFilter]
  );

  const refresh = () => setReloadVersion((version) => version + 1);

  const approve = async (row: JournalRow) => {
    if (!supabase || !hasPermission("accounting.approve")) return;
    setWorkingId(row.id);
    setErrorMessage(null);
    const { error } = await supabase.rpc("approve_journal_entry", {
      p_entry_id: row.id,
    });
    setWorkingId(null);
    if (error) {
      setErrorMessage(`Không duyệt được ${row.entryNo}: ${error.message}`);
      return;
    }
    refresh();
  };

  const cancel = async (row: JournalRow) => {
    if (!supabase || !hasPermission("accounting.delete")) return;
    const reason = window.prompt(`Lý do hủy bút toán ${row.entryNo}:`, "Hủy theo yêu cầu");
    if (reason === null) return;
    setWorkingId(row.id);
    setErrorMessage(null);
    const { error } = await supabase.rpc("cancel_journal_entry", {
      p_entry_id: row.id,
      p_reason: reason,
    });
    setWorkingId(null);
    if (error) {
      setErrorMessage(`Không hủy được ${row.entryNo}: ${error.message}`);
      return;
    }
    refresh();
  };

  const columns = useMemo<ColumnDef<JournalRow, unknown>[]>(
    () => [
      { accessorKey: "entryNo", header: "Số bút toán" },
      { accessorKey: "entryDate", header: "Ngày" },
      { accessorKey: "entryType", header: "Loại" },
      { accessorKey: "description", header: "Diễn giải" },
      {
        accessorKey: "lineCount",
        header: "Số dòng",
      },
      {
        accessorKey: "totalDebit",
        header: "Tổng Nợ",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{formatCurrency(Number(getValue()))}</span>
        ),
      },
      {
        accessorKey: "totalCredit",
        header: "Tổng Có",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{formatCurrency(Number(getValue()))}</span>
        ),
      },
      {
        accessorKey: "status",
        header: "Trạng thái",
        cell: ({ getValue }) => <StatusBadge status={String(getValue())} />,
      },
      {
        id: "actions",
        header: "Thao tác",
        cell: ({ row }) => {
          const entry = row.original;
          const busy = workingId === entry.id;
          return (
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Xem / sửa DRAFT"
                onClick={() => setFormState({ entryId: entry.id })}
                className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-100"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
              {entry.status === "DRAFT" && (
                <button
                  type="button"
                  title={
                    hasPermission("accounting.approve")
                      ? "Duyệt bút toán"
                      : "Cần quyền accounting.approve"
                  }
                  disabled={!hasPermission("accounting.approve") || busy}
                  onClick={() => void approve(entry)}
                  className="rounded border border-emerald-300 p-1 text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              {entry.status !== "CANCELLED" && (
                <button
                  type="button"
                  title={
                    hasPermission("accounting.delete")
                      ? "Hủy bút toán (APPROVED sẽ sinh bút toán đảo)"
                      : "Cần quyền accounting.delete"
                  }
                  disabled={!hasPermission("accounting.delete") || busy}
                  onClick={() => void cancel(entry)}
                  className="rounded border border-rose-300 p-1 text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [hasPermission, workingId]
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {errorMessage && (
        <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {errorMessage}
        </div>
      )}
      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải sổ nhật ký chung...
        </div>
      ) : (
        <ErpDataTable
          title="5.2 Sổ nhật ký chung"
          subtitle="Dữ liệu thật từ journal_entries/journal_lines; hủy bút toán APPROVED tạo bút toán đảo."
          data={filteredRows}
          columns={columns}
          exportFileName="so-nhat-ky-chung"
          canExport={hasPermission("accounting.export")}
          toolbarExtra={
            <>
              {hasPermission("accounting.create") && (
                <button
                  type="button"
                  onClick={() => setFormState({ entryId: null })}
                  className="flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Lập bút toán
                </button>
              )}
              <select
                aria-label="Lọc loại bút toán"
                value={entryTypeFilter}
                onChange={(event) => setEntryTypeFilter(event.target.value)}
                className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Tất cả loại</option>
                <option value="GENERAL">Tổng hợp</option>
                <option value="RECEIPT">Phiếu thu</option>
                <option value="PAYMENT">Phiếu chi</option>
                <option value="BANK_IN">Báo Có</option>
                <option value="BANK_OUT">Báo Nợ</option>
                <option value="SALES">Bán hàng</option>
                <option value="PURCHASE">Mua hàng</option>
                <option value="COGS">Giá vốn</option>
                <option value="PAYROLL">Lương</option>
                <option value="DEPRECIATION">Khấu hao</option>
                <option value="REVERSAL">Bút toán đảo</option>
              </select>
              <select
                aria-label="Lọc trạng thái bút toán"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="DRAFT">DRAFT</option>
                <option value="APPROVED">APPROVED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </>
          }
        />
      )}

      {formState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-3">
          <div className="h-[min(90vh,760px)] w-full max-w-6xl overflow-hidden rounded bg-white shadow-2xl">
            <JournalEntryForm
              key={formState.entryId ?? "new-entry"}
              entryId={formState.entryId}
              onClose={() => setFormState(null)}
              onSaved={refresh}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface AccountingReportsViewProps {
  initialView?: "accounts" | "partners";
}

export function AccountingReportsView({
  initialView = "accounts",
}: AccountingReportsViewProps) {
  const { configured, profile, hasPermission } = useAuth();
  const supabase = useMemo(
    () => (configured ? createSupabaseBrowserClient() : null),
    [configured]
  );
  const [activeView, setActiveView] = useState<"accounts" | "partners">(initialView);
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [partners, setPartners] = useState<PartnerBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!supabase || !profile?.branchId) {
        setErrorMessage(
          !configured
            ? "Chưa cấu hình kết nối Supabase."
            : "Tài khoản chưa được gán chi nhánh."
        );
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMessage(null);
      const [accountResult, partnerResult] = await Promise.all([
        supabase
          .from("v_account_balances")
          .select("*")
          .eq("branch_id", profile.branchId)
          .order("account_code"),
        supabase
          .from("v_partner_balances")
          .select("*")
          .eq("branch_id", profile.branchId)
          .order("partner_code"),
      ]);
      if (!active) return;
      const queryError = accountResult.error ?? partnerResult.error;
      if (queryError) {
        setErrorMessage(`Không tải được báo cáo kế toán: ${queryError.message}`);
        setLoading(false);
        return;
      }
      setAccounts(accountResult.data ?? []);
      setPartners(partnerResult.data ?? []);
      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [configured, profile?.branchId, supabase]);

  const accountColumns = useMemo<ColumnDef<AccountBalance, unknown>[]>(
    () => [
      { accessorKey: "account_code", header: "Mã tài khoản" },
      { accessorKey: "account_name", header: "Tên tài khoản" },
      { accessorKey: "account_group", header: "Nhóm" },
      { accessorKey: "normal_side", header: "Tính chất" },
      {
        accessorKey: "total_debit",
        header: "Phát sinh Nợ",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{formatCurrency(Number(getValue() ?? 0))}</span>
        ),
      },
      {
        accessorKey: "total_credit",
        header: "Phát sinh Có",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{formatCurrency(Number(getValue() ?? 0))}</span>
        ),
      },
      {
        accessorKey: "balance",
        header: "Số dư",
        cell: ({ getValue }) => (
          <span className="font-semibold tabular-nums">
            {formatCurrency(Number(getValue() ?? 0))}
          </span>
        ),
      },
    ],
    []
  );

  const partnerColumns = useMemo<ColumnDef<PartnerBalance, unknown>[]>(
    () => [
      { accessorKey: "partner_code", header: "Mã đối tượng" },
      { accessorKey: "partner_name", header: "Khách hàng / NCC" },
      { accessorKey: "partner_type", header: "Loại đối tượng" },
      { accessorKey: "account_code", header: "TK công nợ" },
      {
        accessorKey: "total_debit",
        header: "Phát sinh Nợ",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{formatCurrency(Number(getValue() ?? 0))}</span>
        ),
      },
      {
        accessorKey: "total_credit",
        header: "Phát sinh Có",
        cell: ({ getValue }) => (
          <span className="tabular-nums">{formatCurrency(Number(getValue() ?? 0))}</span>
        ),
      },
      {
        accessorKey: "net_balance",
        header: "Dư ròng",
        cell: ({ getValue }) => (
          <span className="font-semibold tabular-nums">
            {formatCurrency(Number(getValue() ?? 0))}
          </span>
        ),
      },
    ],
    []
  );

  const totalDebit = accounts.reduce(
    (sum, row) => sum + Number(row.total_debit ?? 0),
    0
  );
  const totalCredit = accounts.reduce(
    (sum, row) => sum + Number(row.total_credit ?? 0),
    0
  );
  const receivable = partners.reduce(
    (sum, row) => sum + Math.max(Number(row.net_balance ?? 0), 0),
    0
  );
  const payable = partners.reduce(
    (sum, row) => sum + Math.max(-Number(row.net_balance ?? 0), 0),
    0
  );

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Đang tổng hợp số dư đã ghi sổ...
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {errorMessage && (
        <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {errorMessage}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-slate-50 px-3 py-2">
        <div>
          <h2 className="text-sm font-bold text-[#1e3a5f]">5.4–5.5 Báo cáo kế toán nội bộ</h2>
          <p className="text-[11px] text-slate-500">
            Số liệu động từ bút toán đã duyệt và bút toán đảo; nháp chưa ghi sổ không được tính.
          </p>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setActiveView("accounts")}
            className={`h-7 rounded border px-2.5 text-xs font-medium ${
              activeView === "accounts"
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-300 bg-white text-slate-700"
            }`}
          >
            Số dư tài khoản
          </button>
          <button
            type="button"
            onClick={() => setActiveView("partners")}
            className={`h-7 rounded border px-2.5 text-xs font-medium ${
              activeView === "partners"
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-300 bg-white text-slate-700"
            }`}
          >
            Công nợ KH/NCC
          </button>
        </div>
      </div>

      {activeView === "accounts" ? (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <SummaryCard label="Tổng phát sinh Nợ" value={totalDebit} />
            <SummaryCard label="Tổng phát sinh Có" value={totalCredit} />
            <SummaryCard label="Tài khoản có phát sinh" value={accounts.length} numeric={false} />
          </div>
          <ErpDataTable
            title="Bảng số dư tài khoản"
            subtitle="Số dư được tính theo tính chất Nợ/Có của tài khoản trên v_account_balances."
            data={accounts}
            columns={accountColumns}
            exportFileName="so-du-tai-khoan"
            canExport={hasPermission("accounting.export")}
          />
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <SummaryCard label="Dư phải thu (Nợ)" value={receivable} />
            <SummaryCard label="Dư phải trả (Có)" value={payable} />
            <SummaryCard label="Dòng công nợ" value={partners.length} numeric={false} />
          </div>
          <ErpDataTable
            title="Công nợ khách hàng / nhà cung cấp"
            subtitle="Tính động từ các bút toán đã ghi sổ trên tài khoản 131 và 331."
            data={partners}
            columns={partnerColumns}
            exportFileName="cong-no-khach-hang-nha-cung-cap"
            canExport={hasPermission("accounting.export")}
          />
        </>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  numeric = true,
}: {
  label: string;
  value: number;
  numeric?: boolean;
}) {
  return (
    <div className="rounded border border-slate-300 bg-white px-3 py-2 shadow-sm">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="mt-1 text-sm font-bold tabular-nums text-[#1e3a5f]">
        {numeric ? `${formatCurrency(value)} đ` : value}
      </div>
    </div>
  );
}
