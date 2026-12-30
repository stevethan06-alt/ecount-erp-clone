"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Check,
  Eye,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatCurrency, formatDate } from "@/lib/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database, Json } from "@/types/database.types";

type ApprovalRequest =
  Database["public"]["Tables"]["approval_requests"]["Row"];
type ApprovalStep = Database["public"]["Tables"]["approval_steps"]["Row"];
type ApproverProfile = Pick<
  Database["public"]["Tables"]["user_profiles"]["Row"],
  "id" | "full_name" | "email" | "branch_id" | "role_id" | "is_active"
>;
type ApprovalRole = Pick<
  Database["public"]["Tables"]["roles"]["Row"],
  "id" | "code" | "name"
>;
type ApprovalBranch = Pick<
  Database["public"]["Tables"]["branches"]["Row"],
  "id" | "code" | "name" | "is_active"
>;

type RequestType =
  | "PURCHASE"
  | "ADVANCE"
  | "PAYMENT"
  | "ADMINISTRATIVE"
  | "ERP_DOCUMENT";
type RequestTab = "mine" | "pending" | "history";
type Notice = { type: "ok" | "err"; text: string };

interface ApprovalForm {
  requestNo: string;
  requestType: RequestType;
  title: string;
  content: string;
  referenceType: string;
  referenceId: string;
  estimatedAmount: string;
  branchId: string;
  dueDate: string;
}

interface ApprovalStepForm {
  key: string;
  assignee: string;
}

interface ApprovalGridRow {
  request: ApprovalRequest;
  requestTypeLabel: string;
  requesterName: string;
  branchLabel: string;
  stepLabel: string;
}

const REQUEST_TYPES: { value: RequestType; label: string }[] = [
  { value: "PURCHASE", label: "Mua sắm" },
  { value: "ADVANCE", label: "Tạm ứng" },
  { value: "PAYMENT", label: "Thanh toán" },
  { value: "ADMINISTRATIVE", label: "Hành chính" },
  { value: "ERP_DOCUMENT", label: "Chứng từ ERP" },
];

const REQUEST_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
] as const;

const inputClass =
  "h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs focus:border-blue-500 focus:outline-none";

function localDate(): string {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

function newRequestNo(): string {
  return `DX-${localDate().replaceAll("-", "")}-${crypto
    .randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
}

function typeLabel(value: string): string {
  return REQUEST_TYPES.find((type) => type.value === value)?.label ?? value;
}

function stepLabel(
  request: ApprovalRequest,
  steps: ApprovalStep[],
  profiles: ApproverProfile[],
  roles: ApprovalRole[]
): string {
  if (request.status !== "SUBMITTED") {
    return request.status === "DRAFT" ? "Chưa gửi duyệt" : "Hoàn tất";
  }
  const step = steps.find(
    (candidate) =>
      candidate.request_id === request.id &&
      candidate.step_order === request.current_step
  );
  if (!step) return `Cấp ${request.current_step}`;
  if (step.approver_id) {
    return (
      profiles.find((profile) => profile.id === step.approver_id)?.full_name ??
      `Người duyệt cấp ${step.step_order}`
    );
  }
  const role = roles.find((candidate) => candidate.code === step.approver_role);
  return role ? `Vai trò: ${role.name}` : `Vai trò: ${step.approver_role}`;
}

export function InternalApprovalsView() {
  const { configured, hasPermission, isAdmin, profile } = useAuth();
  const canCreate = configured && hasPermission("groupware.create");
  const canEdit = configured && hasPermission("groupware.edit");
  const canDelete = configured && hasPermission("groupware.delete");
  const canApprove = configured && hasPermission("groupware.approve");
  const canExport = configured && hasPermission("groupware.export");

  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [steps, setSteps] = useState<ApprovalStep[]>([]);
  const [profiles, setProfiles] = useState<ApproverProfile[]>([]);
  const [roles, setRoles] = useState<ApprovalRole[]>([]);
  const [branches, setBranches] = useState<ApprovalBranch[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [activeTab, setActiveTab] = useState<RequestTab>("mine");
  const [dialog, setDialog] = useState<"form" | "details" | null>(null);
  const [selectedRequest, setSelectedRequest] =
    useState<ApprovalRequest | null>(null);
  const [form, setForm] = useState<ApprovalForm>({
    requestNo: "",
    requestType: "ERP_DOCUMENT",
    title: "",
    content: "",
    referenceType: "",
    referenceId: "",
    estimatedAmount: "",
    branchId: "",
    dueDate: "",
  });
  const [formSteps, setFormSteps] = useState<ApprovalStepForm[]>([]);
  const [responseComment, setResponseComment] = useState("");

  const [typeFilter, setTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const loadData = useCallback(async () => {
    if (!configured) {
      setLoading(false);
      setNotice({
        type: "err",
        text: "Supabase chưa được cấu hình; luồng phê duyệt không thể tải hoặc lưu.",
      });
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      let requestQuery = supabase
        .from("approval_requests")
        .select("*")
        .order("created_at", { ascending: false });
      let profileQuery = supabase
        .from("user_profiles")
        .select("id, full_name, email, branch_id, role_id, is_active")
        .order("full_name");

      if (!isAdmin && profile?.branchId) {
        requestQuery = requestQuery.eq("branch_id", profile.branchId);
        profileQuery = profileQuery.eq("branch_id", profile.branchId);
      }

      const [
        requestResult,
        stepResult,
        profileResult,
        roleResult,
        branchResult,
      ] = await Promise.all([
        requestQuery,
        supabase
          .from("approval_steps")
          .select("*")
          .order("step_order", { ascending: true }),
        profileQuery,
        supabase.from("roles").select("id, code, name").order("name"),
        supabase
          .from("branches")
          .select("id, code, name, is_active")
          .order("code"),
      ]);

      const loadError = [
        requestResult.error,
        stepResult.error,
        profileResult.error,
        roleResult.error,
        branchResult.error,
      ].find((error) => error !== null);
      if (loadError) {
        setNotice({
          type: "err",
          text: `Không tải được dữ liệu phê duyệt: ${loadError.message}`,
        });
        return;
      }

      setRequests(requestResult.data ?? []);
      setSteps(stepResult.data ?? []);
      setProfiles(profileResult.data ?? []);
      setRoles(roleResult.data ?? []);
      setBranches(branchResult.data ?? []);
      setNotice(null);
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? `Không tải được dữ liệu phê duyệt: ${error.message}`
            : "Không tải được dữ liệu phê duyệt do lỗi không xác định.",
      });
    } finally {
      setLoading(false);
    }
  }, [configured, isAdmin, profile?.branchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const profileById = useMemo(
    () => new Map(profiles.map((approver) => [approver.id, approver])),
    [profiles]
  );
  const branchById = useMemo(
    () => new Map(branches.map((branch) => [branch.id, branch])),
    [branches]
  );

  const currentStepFor = useCallback(
    (request: ApprovalRequest) =>
      steps.find(
        (step) =>
          step.request_id === request.id &&
          step.step_order === request.current_step &&
          step.decision === "PENDING"
      ),
    [steps]
  );

  const assignedToCurrentUser = useCallback(
    (request: ApprovalRequest) => {
      const step = currentStepFor(request);
      return Boolean(
        step &&
          profile &&
          (step.approver_id === profile.id ||
            (!step.approver_id &&
              step.approver_role === profile.roleCode))
      );
    },
    [currentStepFor, profile]
  );

  const visibleRequests = useMemo(() => {
    let rows = requests;
    if (activeTab === "mine") {
      rows = rows.filter((request) => request.requester_id === profile?.id);
    } else if (activeTab === "pending") {
      rows = rows.filter(
        (request) =>
          request.status === "SUBMITTED" &&
          (isAdmin || request.requester_id !== profile?.id) &&
          assignedToCurrentUser(request)
      );
    } else {
      if (typeFilter !== "ALL") {
        rows = rows.filter((request) => request.request_type === typeFilter);
      }
      if (statusFilter !== "ALL") {
        rows = rows.filter((request) => request.status === statusFilter);
      }
      if (branchFilter !== "ALL") {
        rows = rows.filter((request) => request.branch_id === branchFilter);
      }
      if (fromDate) {
        rows = rows.filter((request) => request.created_at.slice(0, 10) >= fromDate);
      }
      if (toDate) {
        rows = rows.filter((request) => request.created_at.slice(0, 10) <= toDate);
      }
    }
    return rows;
  }, [
    activeTab,
    assignedToCurrentUser,
    branchFilter,
    fromDate,
    isAdmin,
    profile?.id,
    requests,
    statusFilter,
    toDate,
    typeFilter,
  ]);

  const gridRows = useMemo<ApprovalGridRow[]>(
    () =>
      visibleRequests.map((request) => ({
        request,
        requestTypeLabel: typeLabel(request.request_type),
        requesterName: request.requester_id
          ? profileById.get(request.requester_id)?.full_name ??
            "Tài khoản không còn hoạt động"
          : "Không xác định",
        branchLabel: branchById.get(request.branch_id)?.code ?? request.branch_id,
        stepLabel: stepLabel(request, steps, profiles, roles),
      })),
    [branchById, profileById, profiles, roles, steps, visibleRequests]
  );

  const openNew = () => {
    const defaultBranch =
      profile?.branchId ??
      (isAdmin ? branches.find((branch) => branch.is_active)?.id : undefined) ??
      "";
    setSelectedRequest(null);
    setForm({
      requestNo: newRequestNo(),
      requestType: "ERP_DOCUMENT",
      title: "",
      content: "",
      referenceType: "",
      referenceId: "",
      estimatedAmount: "",
      branchId: defaultBranch,
      dueDate: "",
    });
    setFormSteps([{ key: crypto.randomUUID(), assignee: "" }]);
    setDialog("form");
    setNotice(null);
  };

  const openDetails = (request: ApprovalRequest) => {
    setSelectedRequest(request);
    setResponseComment("");
    setDialog("details");
    setNotice(null);
  };

  const openEdit = (request: ApprovalRequest) => {
    setSelectedRequest(request);
    setForm({
      requestNo: request.request_no,
      requestType: request.request_type as RequestType,
      title: request.title,
      content: request.content ?? "",
      referenceType: request.ref_doc_type ?? "",
      referenceId: request.ref_doc_id ?? "",
      estimatedAmount:
        request.estimated_amount === null
          ? ""
          : String(request.estimated_amount),
      branchId: request.branch_id,
      dueDate: request.due_date ?? "",
    });
    setFormSteps(
      steps
        .filter((step) => step.request_id === request.id)
        .sort((left, right) => left.step_order - right.step_order)
        .map((step) => ({
          key: step.id,
          assignee: step.approver_id
            ? `user:${step.approver_id}`
            : `role:${step.approver_role ?? ""}`,
        }))
    );
    setDialog("form");
    setNotice(null);
  };

  const saveDraft = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canCreate && !selectedRequest) {
      setNotice({ type: "err", text: "Bạn không có quyền groupware.create." });
      return;
    }
    if (selectedRequest && !canEdit) {
      setNotice({ type: "err", text: "Bạn không có quyền groupware.edit." });
      return;
    }
    if (!form.branchId) {
      setNotice({ type: "err", text: "Vui lòng chọn chi nhánh." });
      return;
    }
    const amount = form.estimatedAmount.trim()
      ? Number(form.estimatedAmount)
      : null;
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
      setNotice({ type: "err", text: "Số tiền dự kiến phải là số không âm." });
      return;
    }
    const requestSteps: Json[] = formSteps.map((step, index) => {
      const [kind, assignee] = step.assignee.split(":");
      return {
        step_order: index + 1,
        approver_id: kind === "user" ? assignee : null,
        approver_role: kind === "role" ? assignee : null,
      };
    });

    setSaving(true);
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("save_approval_request", {
        p_request_id: selectedRequest?.id ?? null,
        p_request_no: form.requestNo,
        p_request_type: form.requestType,
        p_title: form.title,
        p_content: form.content.trim() || null,
        p_ref_doc_type: form.referenceType.trim() || null,
        p_ref_doc_id: form.referenceId.trim() || null,
        p_estimated_amount: amount,
        p_branch_id: form.branchId,
        p_due_date: form.dueDate || null,
        p_steps: requestSteps,
      });
      if (error) {
        setNotice({ type: "err", text: `Không lưu được bản nháp: ${error.message}` });
        return;
      }
      setDialog(null);
      setNotice({ type: "ok", text: "Đã lưu bản nháp lên Supabase." });
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? `Không lưu được bản nháp: ${error.message}`
            : "Không lưu được bản nháp do lỗi không xác định.",
      });
    } finally {
      setSaving(false);
    }
  };

  const submitRequest = async (request: ApprovalRequest) => {
    if (!canCreate) {
      setNotice({ type: "err", text: "Bạn không có quyền groupware.create." });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("submit_approval_request", {
        p_request_id: request.id,
      });
      if (error) {
        setNotice({ type: "err", text: `Không gửi được phiếu: ${error.message}` });
        return;
      }
      setDialog(null);
      setNotice({ type: "ok", text: "Phiếu đã được gửi duyệt." });
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? `Không gửi được phiếu: ${error.message}`
            : "Không gửi được phiếu do lỗi không xác định.",
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelRequest = async (request: ApprovalRequest) => {
    if (!canDelete) {
      setNotice({ type: "err", text: "Bạn không có quyền groupware.delete." });
      return;
    }
    const confirmed = window.confirm(
      request.status === "DRAFT"
        ? `Đưa bản nháp ${request.request_no} vào trạng thái đã hủy?`
        : `Hủy phiếu ${request.request_no} đang chờ duyệt?`
    );
    if (!confirmed) return;

    setSaving(true);
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("cancel_approval_request", {
        p_request_id: request.id,
      });
      if (error) {
        setNotice({ type: "err", text: `Không hủy được phiếu: ${error.message}` });
        return;
      }
      setDialog(null);
      setNotice({
        type: "ok",
        text: "Phiếu đã được đánh dấu CANCELLED và lưu lịch sử kiểm toán.",
      });
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? `Không hủy được phiếu: ${error.message}`
            : "Không hủy được phiếu do lỗi không xác định.",
      });
    } finally {
      setSaving(false);
    }
  };

  const actOnStep = async (
    request: ApprovalRequest,
    decision: "APPROVE" | "REJECT"
  ) => {
    if (!canApprove) {
      setNotice({ type: "err", text: "Bạn không có quyền groupware.approve." });
      return;
    }
    if (decision === "REJECT" && !responseComment.trim()) {
      setNotice({ type: "err", text: "Nhập lý do trước khi từ chối." });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("act_approval_step", {
        p_request_id: request.id,
        p_decision: decision,
        p_comment: responseComment.trim() || null,
      });
      if (error) {
        setNotice({
          type: "err",
          text: `Không ghi nhận được phản hồi: ${error.message}`,
        });
        return;
      }
      setDialog(null);
      setNotice({
        type: "ok",
        text: decision === "APPROVE" ? "Đã ghi nhận phê duyệt." : "Đã từ chối phiếu.",
      });
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? `Không ghi nhận được phản hồi: ${error.message}`
            : "Không ghi nhận được phản hồi do lỗi không xác định.",
      });
    } finally {
      setSaving(false);
    }
  };

  const columns = useMemo<ColumnDef<ApprovalGridRow, unknown>[]>(
    () => [
      {
        accessorFn: (row) => row.request.request_no,
        id: "request_no",
        header: "Mã phiếu",
      },
      {
        accessorFn: (row) => row.requestTypeLabel,
        id: "request_type",
        header: "Loại đề xuất",
      },
      {
        accessorFn: (row) => row.request.title,
        id: "title",
        header: "Tiêu đề",
      },
      {
        accessorFn: (row) => row.requesterName,
        id: "requester",
        header: "Người tạo",
      },
      {
        accessorFn: (row) => row.branchLabel,
        id: "branch",
        header: "Chi nhánh",
      },
      {
        accessorFn: (row) => row.request.estimated_amount,
        id: "estimated_amount",
        header: "Số tiền dự kiến",
        cell: ({ getValue }) =>
          getValue() === null
            ? "—"
            : `${formatCurrency(Number(getValue()))} đ`,
      },
      {
        accessorFn: (row) => row.stepLabel,
        id: "current_step",
        header: "Cấp đang chờ",
      },
      {
        accessorFn: (row) => row.request.status,
        id: "status",
        header: "Trạng thái",
        cell: ({ getValue }) => (
          <StatusBadge status={String(getValue())} />
        ),
      },
      {
        accessorFn: (row) => row.request.created_at,
        id: "created_at",
        header: "Ngày tạo",
        cell: ({ getValue }) => formatDate(String(getValue())),
      },
      {
        accessorFn: (row) => row.request.due_date,
        id: "due_date",
        header: "Ngày cần xử lý",
        cell: ({ getValue }) =>
          getValue() ? formatDate(String(getValue())) : "—",
      },
      {
        id: "actions",
        header: "Chi tiết",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => openDetails(row.original.request)}
            className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 px-2 text-[10px] text-slate-700 hover:bg-slate-100"
          >
            <Eye className="h-3 w-3" />
            Mở
          </button>
        ),
      },
    ],
    []
  );

  const selectedSteps = selectedRequest
    ? steps
        .filter((step) => step.request_id === selectedRequest.id)
        .sort((left, right) => left.step_order - right.step_order)
    : [];
  const selectedStep = selectedRequest
    ? currentStepFor(selectedRequest)
    : undefined;
  const isOwner =
    selectedRequest?.requester_id === profile?.id || isAdmin;
  const canEditSelected =
    Boolean(selectedRequest) &&
    selectedRequest?.status === "DRAFT" &&
    isOwner &&
    canEdit;
  const canSubmitSelected =
    Boolean(selectedRequest) &&
    selectedRequest?.status === "DRAFT" &&
    isOwner &&
    canCreate;
  const canCancelSelected =
    Boolean(selectedRequest) &&
    ["DRAFT", "SUBMITTED"].includes(selectedRequest?.status ?? "") &&
    isOwner &&
    canDelete;
  const canActSelected =
    Boolean(selectedRequest) &&
    selectedRequest?.status === "SUBMITTED" &&
    Boolean(selectedStep) &&
    canApprove &&
    (isAdmin || selectedRequest?.requester_id !== profile?.id) &&
    assignedToCurrentUser(selectedRequest);

  const toolbarFilters = (
    <div className="flex flex-wrap items-center gap-1">
      {activeTab === "history" && (
        <>
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Lọc loại đề xuất"
            className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          >
            <option value="ALL">Mọi loại</option>
            {REQUEST_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Lọc trạng thái"
            className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          >
            <option value="ALL">Mọi trạng thái</option>
            {REQUEST_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <select
            value={branchFilter}
            onChange={(event) => setBranchFilter(event.target.value)}
            aria-label="Lọc chi nhánh"
            className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          >
            <option value="ALL">Mọi chi nhánh</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.code}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
            aria-label="Từ ngày tạo"
            className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          />
          <input
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
            aria-label="Đến ngày tạo"
            className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px]"
          />
        </>
      )}
      <button
        type="button"
        onClick={() => void loadData()}
        disabled={loading}
        title="Tải lại dữ liệu"
        className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        Tải lại
      </button>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-white px-3 py-2">
        <div>
          <h2 className="text-sm font-bold text-[#1e3a5f]">
            Groupware · Luồng phê duyệt nội bộ
          </h2>
          <p className="text-[11px] text-slate-500">
            Phiếu, phân công theo người/vai trò, trình tự nhiều cấp và lịch sử xử lý trên Supabase.
          </p>
        </div>
        <div className="flex items-center gap-1">
          {canCreate && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex h-7 items-center gap-1 rounded bg-blue-700 px-2.5 text-xs font-medium text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Phiếu mới
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-300">
        {(
          [
            ["mine", "Phiếu đề xuất của tôi"],
            ["pending", "Chờ tôi duyệt"],
            ["history", "Lịch sử & Tra cứu"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`rounded-t border border-b-0 px-3 py-1.5 text-xs font-medium ${
              activeTab === key
                ? "border-slate-300 bg-white text-blue-800"
                : "border-transparent text-slate-600 hover:bg-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded border px-3 py-2 text-xs ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {notice.text}
        </div>
      )}

      {!configured ? (
        <div className="rounded border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          Supabase chưa được cấu hình. Không thể sử dụng luồng phê duyệt ở chế độ dữ liệu mẫu.
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <ErpDataTable
            title={
              activeTab === "mine"
                ? "Phiếu do tôi tạo"
                : activeTab === "pending"
                  ? "Các cấp đang chờ tôi xử lý"
                  : "Lịch sử phê duyệt"
            }
            subtitle={
              loading
                ? "Đang đồng bộ dữ liệu từ Supabase..."
                : `${gridRows.length} phiếu trong phạm vi quyền hiện tại`
            }
            data={gridRows}
            columns={columns}
            exportFileName="luong-phe-duyet-noi-bo"
            toolbarExtra={toolbarFilters}
            canExport={canExport}
          />
        </div>
      )}

      {dialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-3">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded border border-slate-300 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#1e3a5f]">
                  {dialog === "form"
                    ? selectedRequest
                      ? `Sửa bản nháp ${form.requestNo}`
                      : "Tạo phiếu đề xuất"
                    : selectedRequest?.title}
                </h3>
                {dialog === "details" && selectedRequest && (
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {selectedRequest.request_no} · {typeLabel(selectedRequest.request_type)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDialog(null)}
                aria-label="Đóng"
                className="rounded p-1 text-slate-500 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {dialog === "form" ? (
              <form
                onSubmit={(event) => void saveDraft(event)}
                className="min-h-0 space-y-3 overflow-y-auto p-4"
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="space-y-1 text-[11px] font-medium text-slate-600">
                    Loại đề xuất
                    <select
                      value={form.requestType}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          requestType: event.target.value as RequestType,
                        }))
                      }
                      className={inputClass}
                    >
                      {REQUEST_TYPES.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-[11px] font-medium text-slate-600">
                    Chi nhánh
                    <select
                      value={form.branchId}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          branchId: event.target.value,
                        }))
                      }
                      disabled={!isAdmin}
                      className={`${inputClass} disabled:bg-slate-100`}
                    >
                      <option value="">Chọn chi nhánh</option>
                      {branches
                        .filter(
                          (branch) =>
                            branch.is_active ||
                            branch.id === selectedRequest?.branch_id
                        )
                        .map((branch) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.code} — {branch.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-[11px] font-medium text-slate-600 md:col-span-2">
                    Tiêu đề
                    <input
                      required
                      maxLength={250}
                      value={form.title}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          title: event.target.value,
                        }))
                      }
                      className={inputClass}
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-medium text-slate-600">
                    Số tiền dự kiến (đ)
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.estimatedAmount}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          estimatedAmount: event.target.value,
                        }))
                      }
                      className={inputClass}
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-medium text-slate-600">
                    Ngày cần xử lý
                    <input
                      type="date"
                      value={form.dueDate}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          dueDate: event.target.value,
                        }))
                      }
                      className={inputClass}
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-medium text-slate-600 md:col-span-2">
                    Nội dung chi tiết
                    <textarea
                      rows={4}
                      value={form.content}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          content: event.target.value,
                        }))
                      }
                      className="w-full rounded border border-slate-300 bg-white p-2 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-medium text-slate-600">
                    Loại chứng từ liên quan
                    <input
                      maxLength={50}
                      placeholder="Ví dụ: PURCHASE_ORDER"
                      value={form.referenceType}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          referenceType: event.target.value,
                        }))
                      }
                      className={inputClass}
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-medium text-slate-600">
                    UUID chứng từ liên quan
                    <input
                      placeholder="Dán UUID từ chứng từ ERP"
                      value={form.referenceId}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          referenceId: event.target.value,
                        }))
                      }
                      className={inputClass}
                    />
                  </label>
                </div>

                <section className="space-y-2 rounded border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-700">
                      Trình tự các cấp duyệt
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setFormSteps((current) => [
                          ...current,
                          { key: crypto.randomUUID(), assignee: "" },
                        ])
                      }
                      className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                    >
                      Thêm cấp
                    </button>
                  </div>
                  {formSteps.map((step, index) => (
                    <div
                      key={step.key}
                      className="flex items-center gap-2"
                    >
                      <span className="w-16 shrink-0 text-[11px] font-medium text-slate-600">
                        Cấp {index + 1}
                      </span>
                      <select
                        required
                        value={step.assignee}
                        onChange={(event) =>
                          setFormSteps((current) =>
                            current.map((candidate) =>
                              candidate.key === step.key
                                ? { ...candidate, assignee: event.target.value }
                                : candidate
                            )
                          )
                        }
                        className={inputClass}
                      >
                        <option value="">Chọn người hoặc vai trò duyệt</option>
                        <optgroup label="Người dùng">
                          {profiles
                            .filter(
                              (approver) =>
                                approver.is_active &&
                                (isAdmin || approver.id !== profile?.id)
                            )
                            .map((approver) => (
                              <option
                                key={approver.id}
                                value={`user:${approver.id}`}
                              >
                                {approver.full_name} · {approver.email}
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label="Vai trò">
                          {roles.map((role) => (
                            <option
                              key={role.id}
                              value={`role:${role.code}`}
                            >
                              {role.name} ({role.code})
                            </option>
                          ))}
                        </optgroup>
                      </select>
                      <button
                        type="button"
                        disabled={formSteps.length === 1}
                        onClick={() =>
                          setFormSteps((current) =>
                            current.filter((candidate) => candidate.key !== step.key)
                          )
                        }
                        aria-label={`Xóa cấp ${index + 1}`}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50 disabled:text-slate-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </section>

                {notice?.type === "err" && (
                  <p role="alert" className="text-xs text-rose-700">
                    {notice.text}
                  </p>
                )}
                <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    className="h-8 rounded border border-slate-300 px-3 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={saving || (!selectedRequest && !canCreate) || (selectedRequest !== null && !canEdit)}
                    className="h-8 rounded bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    {saving ? "Đang lưu..." : "Lưu bản nháp"}
                  </button>
                </div>
              </form>
            ) : selectedRequest ? (
              <div className="min-h-0 space-y-4 overflow-y-auto p-4">
                <div className="grid gap-x-6 gap-y-2 text-xs md:grid-cols-2">
                  <p>
                    <span className="text-slate-500">Loại:</span>{" "}
                    <strong>{typeLabel(selectedRequest.request_type)}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">Trạng thái:</span>{" "}
                    <StatusBadge status={selectedRequest.status} />
                  </p>
                  <p>
                    <span className="text-slate-500">Người tạo:</span>{" "}
                    {selectedRequest.requester_id
                      ? profileById.get(selectedRequest.requester_id)?.full_name ??
                        "Tài khoản không còn hoạt động"
                      : "Không xác định"}
                  </p>
                  <p>
                    <span className="text-slate-500">Chi nhánh:</span>{" "}
                    {branchById.get(selectedRequest.branch_id)?.name ??
                      selectedRequest.branch_id}
                  </p>
                  <p>
                    <span className="text-slate-500">Số tiền dự kiến:</span>{" "}
                    {selectedRequest.estimated_amount === null
                      ? "—"
                      : `${formatCurrency(selectedRequest.estimated_amount)} đ`}
                  </p>
                  <p>
                    <span className="text-slate-500">Ngày cần xử lý:</span>{" "}
                    {selectedRequest.due_date
                      ? formatDate(selectedRequest.due_date)
                      : "—"}
                  </p>
                  <p>
                    <span className="text-slate-500">Ngày tạo:</span>{" "}
                    {new Date(selectedRequest.created_at).toLocaleString("vi-VN")}
                  </p>
                  <p>
                    <span className="text-slate-500">Cấp hiện tại:</span>{" "}
                    {stepLabel(selectedRequest, steps, profiles, roles)}
                  </p>
                  {selectedRequest.ref_doc_id && (
                    <p className="md:col-span-2">
                      <span className="text-slate-500">Chứng từ liên quan:</span>{" "}
                      <strong>{selectedRequest.ref_doc_type}</strong>{" "}
                      <code className="text-[11px]">{selectedRequest.ref_doc_id}</code>
                    </p>
                  )}
                </div>
                <div className="rounded border border-slate-200 p-3">
                  <h4 className="mb-1 text-[11px] font-semibold text-slate-600">
                    Nội dung chi tiết
                  </h4>
                  <p className="whitespace-pre-wrap text-xs text-slate-800">
                    {selectedRequest.content || "Không có nội dung bổ sung."}
                  </p>
                </div>

                <section>
                  <h4 className="mb-2 text-xs font-semibold text-[#1e3a5f]">
                    Tiến trình phê duyệt
                  </h4>
                  <ol className="space-y-2">
                    {selectedSteps.length ? (
                      selectedSteps.map((step, index) => {
                        const assignedProfile = step.approver_id
                          ? profileById.get(step.approver_id)
                          : undefined;
                        const actedProfile = step.acted_by
                          ? profileById.get(step.acted_by)
                          : undefined;
                        const role = roles.find(
                          (candidate) => candidate.code === step.approver_role
                        );
                        const stepStatus =
                          step.decision === "PENDING"
                            ? selectedRequest.status === "SUBMITTED" &&
                              selectedRequest.current_step === step.step_order
                              ? "SUBMITTED"
                              : "PENDING"
                            : step.decision;
                        return (
                          <li
                            key={step.id}
                            className="relative flex gap-3 rounded border border-slate-200 bg-slate-50 p-3"
                          >
                            <div className="flex w-7 shrink-0 flex-col items-center">
                              <span
                                className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${
                                  step.decision === "APPROVED"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : step.decision === "REJECTED"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-blue-100 text-blue-700"
                                }`}
                              >
                                {index + 1}
                              </span>
                              {index < selectedSteps.length - 1 && (
                                <span className="mt-1 h-full min-h-4 w-px bg-slate-300" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-slate-800">
                                  Cấp {step.step_order}:{" "}
                                  {assignedProfile?.full_name ??
                                    (role ? `Vai trò ${role.name}` : "Chưa xác định")}
                                </p>
                                <StatusBadge status={stepStatus} />
                              </div>
                              <p className="mt-1 text-[11px] text-slate-500">
                                {step.acted_by
                                  ? `Phản hồi bởi ${actedProfile?.full_name ?? "tài khoản không còn hoạt động"}`
                                  : step.approver_id
                                    ? `Được giao cho ${assignedProfile?.email ?? "người duyệt"}`
                                    : `Được giao cho vai trò ${role?.name ?? step.approver_role}`}
                                {step.decided_at
                                  ? ` · ${new Date(step.decided_at).toLocaleString("vi-VN")}`
                                  : ""}
                              </p>
                              {step.comment && (
                                <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">
                                  {step.comment}
                                </p>
                              )}
                            </div>
                          </li>
                        );
                      })
                    ) : (
                      <li className="text-xs text-slate-500">
                        Phiếu chưa có bước phê duyệt.
                      </li>
                    )}
                  </ol>
                </section>

                {canActSelected && (
                  <section className="space-y-2 rounded border border-blue-200 bg-blue-50 p-3">
                    <label className="block space-y-1 text-[11px] font-medium text-slate-700">
                      Ghi chú phản hồi (bắt buộc khi từ chối)
                      <textarea
                        rows={2}
                        value={responseComment}
                        onChange={(event) => setResponseComment(event.target.value)}
                        className="w-full rounded border border-slate-300 bg-white p-2 text-xs focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving || !responseComment.trim()}
                        onClick={() =>
                          void actOnStep(selectedRequest, "REJECT")
                        }
                        className="h-7 rounded border border-rose-300 bg-white px-3 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        Từ chối
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void actOnStep(selectedRequest, "APPROVE")
                        }
                        className="inline-flex h-7 items-center gap-1 rounded bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Duyệt
                      </button>
                    </div>
                  </section>
                )}

                {notice?.type === "err" && (
                  <p role="alert" className="text-xs text-rose-700">
                    {notice.text}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
                  {canEditSelected && (
                    <button
                      type="button"
                      onClick={() => openEdit(selectedRequest)}
                      className="h-8 rounded border border-blue-300 px-3 text-xs font-medium text-blue-700 hover:bg-blue-50"
                    >
                      Sửa bản nháp
                    </button>
                  )}
                  {canSubmitSelected && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void submitRequest(selectedRequest)}
                      className="inline-flex h-8 items-center gap-1 rounded bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Gửi duyệt
                    </button>
                  )}
                  {canCancelSelected && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void cancelRequest(selectedRequest)}
                      className="inline-flex h-8 items-center gap-1 rounded border border-rose-300 px-3 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {selectedRequest.status === "DRAFT"
                        ? "Xóa bản nháp"
                        : "Hủy phiếu"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    className="h-8 rounded border border-slate-300 px-3 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
