"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Plus, Save, Trash2, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatCurrency } from "@/lib/format";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { Tables } from "@/types/database.types";

type AccountRow = Tables<"chart_of_accounts">;
type BankAccountRow = Tables<"bank_accounts">;
type PartnerRow = Tables<"partners">;
type EntryType = "GENERAL" | "RECEIPT" | "PAYMENT" | "BANK_IN" | "BANK_OUT";

interface JournalLineDraft {
  id: string;
  accountCode: string;
  partnerId: string;
  bankAccountId: string;
  debit: string;
  credit: string;
  description: string;
}

interface JournalEntryFormProps {
  entryId?: string | null;
  onClose?: () => void;
  onSaved?: () => void;
}

const entryTypeOptions: { value: EntryType; label: string }[] = [
  { value: "GENERAL", label: "Bút toán tổng hợp" },
  { value: "RECEIPT", label: "Phiếu thu" },
  { value: "PAYMENT", label: "Phiếu chi" },
  { value: "BANK_IN", label: "Báo Có / Nhận tiền" },
  { value: "BANK_OUT", label: "Báo Nợ / Chuyển tiền" },
];

function emptyLine(id: string): JournalLineDraft {
  return {
    id,
    accountCode: "",
    partnerId: "",
    bankAccountId: "",
    debit: "0",
    credit: "0",
    description: "",
  };
}

function newEntryNumber() {
  const date = new Date();
  const day = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  return `JE-${day}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

export function JournalEntryForm({
  entryId: initialEntryId = null,
  onClose,
  onSaved,
}: JournalEntryFormProps) {
  const { configured, profile, hasPermission } = useAuth();
  const supabase = useMemo(
    () => (configured ? createSupabaseBrowserClient() : null),
    [configured]
  );
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccountRow[]>([]);
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [entryId, setEntryId] = useState<string | null>(initialEntryId);
  const [entryNo, setEntryNo] = useState("");
  const [entryDate, setEntryDate] = useState("");
  const [entryType, setEntryType] = useState<EntryType>("GENERAL");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<"DRAFT" | "APPROVED" | "CANCELLED">("DRAFT");
  const [lines, setLines] = useState<JournalLineDraft[]>([
    emptyLine("line-1"),
    emptyLine("line-2"),
  ]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const canCreate = hasPermission("accounting.create");
  const canEdit = hasPermission("accounting.edit");
  const isReadOnly = status !== "DRAFT" || (entryId ? !canEdit : !canCreate);
  const maxJournalAmount = 10 ** 16;

  const totals = useMemo(
    () =>
      lines.reduce(
        (sum, line) => ({
          debit: sum.debit + (Number(line.debit) || 0),
          credit: sum.credit + (Number(line.credit) || 0),
        }),
        { debit: 0, credit: 0 }
      ),
    [lines]
  );
  const isBalanced =
    totals.debit > 0 &&
    Number.isFinite(totals.debit) &&
    Number.isFinite(totals.credit) &&
    totals.debit < maxJournalAmount &&
    totals.credit < maxJournalAmount &&
    Math.round(totals.debit * 100) === Math.round(totals.credit * 100);
  const difference = totals.debit - totals.credit;
  const messageSucceeded = message?.startsWith("Đã lưu bút toán") ?? false;

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!supabase || !profile?.branchId) {
        setLoading(false);
        setMessage(
          !configured
            ? "Chưa cấu hình kết nối Supabase."
            : "Tài khoản chưa được gán chi nhánh."
        );
        return;
      }

      setLoading(true);
      setMessage(null);
      const [accountResult, bankResult, partnerResult] = await Promise.all([
        supabase
          .from("chart_of_accounts")
          .select("*")
          .eq("is_active", true)
          .eq("is_detail", true)
          .order("code"),
        supabase
          .from("bank_accounts")
          .select("*")
          .eq("branch_id", profile.branchId)
          .eq("is_active", true)
          .order("code"),
        supabase
          .from("partners")
          .select("*")
          .eq("is_active", true)
          .order("code"),
      ]);

      if (!active) return;
      const loadError =
        accountResult.error ?? bankResult.error ?? partnerResult.error;
      if (loadError) {
        setMessage(`Không tải được danh mục kế toán: ${loadError.message}`);
        setLoading(false);
        return;
      }

      setAccounts(accountResult.data ?? []);
      setBankAccounts(bankResult.data ?? []);
      setPartners(partnerResult.data ?? []);

      if (initialEntryId) {
        const { data: entry, error: entryError } = await supabase
          .from("journal_entries")
          .select("*")
          .eq("id", initialEntryId)
          .eq("branch_id", profile.branchId)
          .maybeSingle();
        if (entryError || !entry) {
          setMessage(
            `Không tải được bút toán: ${entryError?.message ?? "Không tìm thấy chứng từ trong chi nhánh."}`
          );
          setLoading(false);
          return;
        }
        const { data: entryLines, error: linesError } = await supabase
          .from("journal_lines")
          .select("*")
          .eq("entry_id", initialEntryId)
          .order("line_no");
        if (linesError) {
          setMessage(`Không tải được dòng bút toán: ${linesError.message}`);
          setLoading(false);
          return;
        }
        if (!active) return;
        setEntryId(entry.id);
        setEntryNo(entry.entry_no);
        setEntryDate(entry.entry_date);
        setEntryType(
          entryTypeOptions.some((option) => option.value === entry.entry_type)
            ? (entry.entry_type as EntryType)
            : "GENERAL"
        );
        setDescription(entry.description);
        setStatus(entry.status);
        setLines(
          (entryLines ?? []).map((line) => ({
            id: line.id,
            accountCode: line.account_code,
            partnerId: line.partner_id ?? "",
            bankAccountId: line.bank_account_id ?? "",
            debit: String(line.debit),
            credit: String(line.credit),
            description: line.description ?? "",
          }))
        );
      } else {
        const date = new Date();
        setEntryDate(date.toISOString().slice(0, 10));
        setEntryNo(newEntryNumber());
      }
      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [configured, initialEntryId, profile?.branchId, supabase]);

  const updateLine = (id: string, patch: Partial<JournalLineDraft>) => {
    setLines((current) =>
      current.map((line) => (line.id === id ? { ...line, ...patch } : line))
    );
  };

  const saveDraft = async () => {
    if (!supabase || isReadOnly) return;
    if (
      !entryNo.trim() ||
      entryNo.trim().length > 40 ||
      !entryDate ||
      Number.isNaN(Date.parse(entryDate)) ||
      !description.trim()
    ) {
      setMessage("Nhập số bút toán (tối đa 40 ký tự), ngày hạch toán hợp lệ và diễn giải.");
      return;
    }
    if (lines.length < 2) {
      setMessage("Bút toán cần ít nhất hai dòng Nợ/Có.");
      return;
    }

    const invalidLineIndex = lines.findIndex((line) => {
      const account = accounts.find(
        (candidate) =>
          candidate.code === line.accountCode &&
          candidate.is_active &&
          candidate.is_detail
      );
      const partner = line.partnerId
        ? partners.find(
            (candidate) => candidate.id === line.partnerId && candidate.is_active
          )
        : null;
      const bankAccount = line.bankAccountId
        ? bankAccounts.find(
            (candidate) =>
              candidate.id === line.bankAccountId && candidate.is_active
          )
        : null;
      const debit = Number(line.debit);
      const credit = Number(line.credit);
      const validAmount = (value: string, amount: number) =>
        value.trim() !== "" &&
        Number.isFinite(amount) &&
        amount >= 0 &&
        amount < maxJournalAmount &&
        /^\d+(?:\.\d{1,2})?$/.test(value.trim());

      return (
        !account ||
        !validAmount(line.debit, debit) ||
        !validAmount(line.credit, credit) ||
        !((debit > 0 && credit === 0) || (credit > 0 && debit === 0)) ||
        (account.track_partner && !partner) ||
        (line.partnerId && !partner) ||
        (line.bankAccountId &&
          (!bankAccount || bankAccount.gl_account_code !== account.code)) ||
        (bankAccount &&
          ((entryType === "RECEIPT" || entryType === "BANK_IN")
            ? debit <= 0
            : (entryType === "PAYMENT" || entryType === "BANK_OUT") &&
              credit <= 0))
      );
    });
    if (invalidLineIndex >= 0) {
      setMessage(
        `Dòng ${invalidLineIndex + 1}: chọn tài khoản hợp lệ; số tiền phải không âm, tối đa 2 chữ số thập phân và chỉ nhập một bên Nợ/Có lớn hơn 0. Kiểm tra thêm đối tượng công nợ và quỹ/ngân hàng.`
      );
      return;
    }
    if (
      !Number.isFinite(totals.debit) ||
      !Number.isFinite(totals.credit) ||
      totals.debit >= maxJournalAmount ||
      totals.credit >= maxJournalAmount
    ) {
      setMessage("Tổng Nợ/Có vượt giới hạn số tiền của chứng từ; vui lòng kiểm tra các dòng.");
      return;
    }

    if (
      ["RECEIPT", "PAYMENT", "BANK_IN", "BANK_OUT"].includes(entryType) &&
      !lines.some((line) => Boolean(line.bankAccountId))
    ) {
      setMessage("Phiếu Thu/Chi và Báo Có/Nợ cần gắn ít nhất một quỹ hoặc tài khoản ngân hàng.");
      return;
    }
    if (!isBalanced) {
      setMessage(
        `Bút toán cần ít nhất hai dòng và phải cân bằng. Chênh lệch hiện tại: ${formatCurrency(difference)} đ.`
      );
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("save_journal_entry", {
        p_entry_id: entryId,
        p_entry_no: entryNo.trim(),
        p_entry_date: entryDate,
        p_entry_type: entryType,
        p_description: description.trim(),
        p_lines: lines.map((line) => ({
          account_code: line.accountCode,
          partner_id: line.partnerId || null,
          bank_account_id: line.bankAccountId || null,
          debit: Number(line.debit),
          credit: Number(line.credit),
          description: line.description.trim() || null,
        })),
      });
      if (error) throw error;
      if (!data) throw new Error("RPC lưu bút toán không trả về mã bút toán đã ghi.");
      setEntryId(data);
      setStatus("DRAFT");
      setMessage("Đã lưu bút toán DRAFT. Bút toán chưa được ghi sổ.");
      onSaved?.();
    } catch (error) {
      setMessage(
        `Không lưu được bút toán: ${
          error instanceof Error ? error.message : "Lỗi Supabase không xác định."
        }`
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Đang tải dữ liệu kế toán...
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-xs">
      <div className="sticky top-0 z-20 border-b border-slate-200 bg-white px-3 py-2">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#1e3a5f]">
              {entryId ? "Chi tiết bút toán kép" : "Lập bút toán kép / Thu Chi"}
            </h2>
            <p className="text-[11px] text-slate-500">
              <span className="font-mono tabular-nums">{entryNo || "JE-..."}</span>
              <span className="mx-2 text-slate-300">·</span>
              Lưu nháp không ghi sổ; chỉ bút toán cân bằng mới được lưu và trình duyệt.
            </p>
            <div className="mt-1.5 flex items-center gap-1.5">
              {(["DRAFT", "APPROVED", "CANCELLED"] as const).map((step, index) => {
                const currentIndex = status === "DRAFT" ? 0 : status === "APPROVED" ? 1 : 2;
                const reached = index <= currentIndex;
                return (
                  <React.Fragment key={step}>
                    {index > 0 && <span className={`h-px w-5 ${index <= currentIndex ? "bg-indigo-400" : "bg-slate-200"}`} />}
                    <StatusBadge status={step} className={reached ? "" : "opacity-50"} />
                  </React.Fragment>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" />
                Đóng
              </button>
            )}
            <button
              type="button"
              disabled={isReadOnly || saving}
              onClick={() => void saveDraft()}
              title={
                isReadOnly
                  ? entryId
                    ? "Cần quyền accounting.edit để sửa DRAFT"
                    : "Cần quyền accounting.create để lập bút toán"
                  : "Lưu bút toán DRAFT"
              }
              className="flex h-7 items-center gap-1 rounded bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Lưu nháp
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Số bút toán
            <input
              value={entryNo}
              onChange={(event) => setEntryNo(event.target.value)}
              disabled={isReadOnly}
              className="h-7 rounded border border-slate-300 bg-white px-2 text-xs font-semibold disabled:bg-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Ngày hạch toán
            <input
              type="date"
              value={entryDate}
              onChange={(event) => setEntryDate(event.target.value)}
              disabled={isReadOnly}
              className="h-7 rounded border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Loại chứng từ
            <select
              value={entryType}
              onChange={(event) => setEntryType(event.target.value as EntryType)}
              disabled={isReadOnly}
              className="h-7 rounded border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100"
            >
              {entryTypeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Diễn giải
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={isReadOnly}
              className="h-7 rounded border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100"
            />
          </label>
        </div>

        {message && (
          <div
            role={messageSucceeded ? "status" : "alert"}
            className={`mt-2 rounded border px-2.5 py-1.5 text-xs ${
              messageSucceeded
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {message}
          </div>
        )}
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        <div className="w-full min-w-0 overflow-x-auto">
        <table className="w-full min-w-[920px] border-collapse text-xs">
          <thead className="sticky top-0 bg-[#eaf0f7] text-[#1e3a5f]">
            <tr>
              <th className="w-9 border-r border-b border-slate-300 px-1.5 py-1.5 text-center">#</th>
              <th className="min-w-52 border-r border-b border-slate-300 px-2 py-1.5 text-left">Tài khoản</th>
              <th className="min-w-44 border-r border-b border-slate-300 px-2 py-1.5 text-left">Đối tượng</th>
              <th className="min-w-44 border-r border-b border-slate-300 px-2 py-1.5 text-left">Quỹ / Ngân hàng</th>
              <th className="w-32 border-r border-b border-slate-300 px-2 py-1.5 text-right">Nợ</th>
              <th className="w-32 border-r border-b border-slate-300 px-2 py-1.5 text-right">Có</th>
              <th className="min-w-48 border-r border-b border-slate-300 px-2 py-1.5 text-left">Diễn giải dòng</th>
              <th className="w-9 border-b border-slate-300 px-1 py-1.5 text-center">Xóa</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const account = accounts.find((row) => row.code === line.accountCode);
              return (
                <tr key={line.id} className="border-b border-slate-200">
                  <td className="border-r border-slate-200 px-1.5 py-1 text-center text-[11px] text-slate-400">
                    {index + 1}
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <select
                      value={line.accountCode}
                      disabled={isReadOnly}
                      onChange={(event) => {
                        const accountCode = event.target.value;
                        const selectedBank = bankAccounts.find(
                          (bank) => bank.id === line.bankAccountId
                        );
                        updateLine(line.id, {
                          accountCode,
                          bankAccountId:
                            selectedBank?.gl_account_code === accountCode
                              ? line.bankAccountId
                              : "",
                        });
                      }}
                      className="h-7 w-full bg-transparent px-2 text-xs focus:bg-yellow-50 focus:outline-none disabled:bg-slate-100"
                    >
                      <option value="">-- Chọn TK --</option>
                      {accounts.map((accountRow) => (
                        <option key={accountRow.code} value={accountRow.code}>
                          {accountRow.code} - {accountRow.name}
                          {accountRow.track_partner ? " *" : ""}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <select
                      value={line.partnerId}
                      disabled={isReadOnly}
                      onChange={(event) =>
                        updateLine(line.id, { partnerId: event.target.value })
                      }
                      className="h-7 w-full bg-transparent px-2 text-xs focus:bg-yellow-50 focus:outline-none disabled:bg-slate-100"
                    >
                      <option value="">
                        {account?.track_partner ? "-- Bắt buộc --" : "(Không bắt buộc)"}
                      </option>
                      {partners.map((partner) => (
                        <option key={partner.id} value={partner.id}>
                          {partner.code} - {partner.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <select
                      value={line.bankAccountId}
                      disabled={isReadOnly}
                      onChange={(event) => {
                        const bankAccountId = event.target.value;
                        const bank = bankAccounts.find((row) => row.id === bankAccountId);
                        updateLine(line.id, {
                          bankAccountId,
                          ...(bank ? { accountCode: bank.gl_account_code } : {}),
                        });
                      }}
                      className="h-7 w-full bg-transparent px-2 text-xs focus:bg-yellow-50 focus:outline-none disabled:bg-slate-100"
                    >
                      <option value="">(Không gắn)</option>
                      {bankAccounts.map((bank) => (
                        <option key={bank.id} value={bank.id}>
                          {bank.code} - {bank.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.debit}
                      disabled={isReadOnly}
                      onChange={(event) => {
                        const debit = event.target.value;
                        updateLine(line.id, {
                          debit,
                          credit: Number(debit) > 0 ? "0" : line.credit,
                        });
                      }}
                      className="h-7 w-full bg-transparent px-2 text-right tabular-nums focus:bg-yellow-50 focus:outline-none disabled:bg-slate-100"
                    />
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.credit}
                      disabled={isReadOnly}
                      onChange={(event) => {
                        const credit = event.target.value;
                        updateLine(line.id, {
                          credit,
                          debit: Number(credit) > 0 ? "0" : line.debit,
                        });
                      }}
                      className="h-7 w-full bg-transparent px-2 text-right tabular-nums focus:bg-yellow-50 focus:outline-none disabled:bg-slate-100"
                    />
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <input
                      value={line.description}
                      disabled={isReadOnly}
                      onChange={(event) =>
                        updateLine(line.id, { description: event.target.value })
                      }
                      className="h-7 w-full bg-transparent px-2 text-xs focus:bg-yellow-50 focus:outline-none disabled:bg-slate-100"
                    />
                  </td>
                  <td className="px-1 py-1 text-center">
                    <button
                      type="button"
                      disabled={isReadOnly || lines.length <= 2}
                      onClick={() =>
                        setLines((current) =>
                          current.length > 2
                            ? current.filter((row) => row.id !== line.id)
                            : current
                        )
                      }
                      title={isReadOnly ? "Không thể sửa bút toán này" : "Xóa dòng"}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      <div className={`sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2 text-xs shadow-[0_-2px_8px_rgb(15_23_42/4%)] ${isBalanced ? "border-emerald-200 bg-emerald-50/80" : "border-rose-200 bg-rose-50/80"}`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() =>
              setLines((current) => [...current, emptyLine(crypto.randomUUID())])
            }
            className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm dòng
          </button>
          {isBalanced ? (
            <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Cân bằng Nợ = Có
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 font-semibold text-rose-700">
              <AlertTriangle className="h-3.5 w-3.5" />
              Chênh lệch: {formatCurrency(difference)} đ
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span>
            Tổng Nợ: <strong className="tabular-nums">{formatCurrency(totals.debit)}</strong>
          </span>
          <span>
            Tổng Có: <strong className="tabular-nums">{formatCurrency(totals.credit)}</strong>
          </span>
          <span>
            Chênh lệch: <strong className="tabular-nums">{formatCurrency(Math.abs(difference))}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
