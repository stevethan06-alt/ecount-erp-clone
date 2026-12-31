"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  Download,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { exportRowsToExcel } from "@/lib/excel";
import {
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  permCode,
} from "@/lib/permissions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface BranchRow {
  id: string;
  code: string;
  name: string;
}

interface RoleRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_system: boolean;
}

interface PermissionRow {
  id: string;
  code: string;
  module: string;
  description: string | null;
}

interface UserProfileRow {
  id: string;
  email: string;
  full_name: string;
  branch_id: string | null;
  role_id: string | null;
  is_active: boolean;
}

export function RbacAdminView() {
  const { configured, hasPermission, refresh: refreshAuth } = useAuth();
  const [subTab, setSubTab] = useState<"users" | "roles">("users");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [permissions, setPermissions] = useState<PermissionRow[]>([]);
  const [users, setUsers] = useState<UserProfileRow[]>([]);
  const [rolePermMap, setRolePermMap] = useState<Record<string, Set<string>>>({});

  // Form tạo tài khoản nhân viên
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newBranchId, setNewBranchId] = useState("");
  const [newRoleId, setNewRoleId] = useState("");

  // Form tạo/sửa vai trò & chỉnh ma trận quyền
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [newRoleCode, setNewRoleCode] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [draftPermCodes, setDraftPermCodes] = useState<Set<string>>(new Set());

  const canView = hasPermission("system.view");
  const canCreate = hasPermission("system.create");
  const canEdit = hasPermission("system.edit");
  const canDelete = hasPermission("system.delete");
  const canExport = hasPermission("system.export");

  const permIdByCode = useMemo(() => {
    const map = new Map<string, string>();
    permissions.forEach((p) => map.set(p.code, p.id));
    return map;
  }, [permissions]);

  const loadData = useCallback(async () => {
    if (!configured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const [brRes, rRes, pRes, rpRes, uRes] = await Promise.all([
        supabase.from("branches").select("id, code, name").order("code"),
        supabase.from("roles").select("id, code, name, description, is_system").order("code"),
        supabase.from("permissions").select("id, code, module, description").order("code"),
        supabase.from("role_permissions").select("role_id, permission_id"),
        supabase
          .from("user_profiles")
          .select("id, email, full_name, branch_id, role_id, is_active")
          .order("email"),
      ]);

      if (brRes.error) throw new Error(`Không tải được chi nhánh: ${brRes.error.message}`);
      if (rRes.error) throw new Error(`Không tải được vai trò: ${rRes.error.message}`);
      if (pRes.error) throw new Error(`Không tải được danh sách quyền: ${pRes.error.message}`);
      if (rpRes.error) throw new Error(`Không tải được ma trận quyền: ${rpRes.error.message}`);
      if (uRes.error) throw new Error(`Không tải được tài khoản: ${uRes.error.message}`);

      const brList = (brRes.data ?? []) as BranchRow[];
      const roleList = (rRes.data ?? []) as RoleRow[];
      const permList = (pRes.data ?? []) as PermissionRow[];
      const userList = (uRes.data ?? []) as UserProfileRow[];

      const permCodeById = new Map<string, string>();
      permList.forEach((p) => permCodeById.set(p.id, p.code));

      const map: Record<string, Set<string>> = {};
      roleList.forEach((r) => {
        map[r.id] = new Set();
      });
      (rpRes.data ?? []).forEach((rp) => {
        const code = permCodeById.get(rp.permission_id);
        if (code && map[rp.role_id]) {
          map[rp.role_id].add(code);
        }
      });

      setBranches(brList);
      setRoles(roleList);
      setPermissions(permList);
      setUsers(userList);
      setRolePermMap(map);

      if (!newBranchId && brList[0]) setNewBranchId(brList[0].id);
      if (!newRoleId) {
        const viewer = roleList.find((r) => r.code === "VIEWER") ?? roleList[0];
        if (viewer) setNewRoleId(viewer.id);
      }

      const activeRole =
        roleList.find((r) => r.id === selectedRoleId) ?? roleList[0];
      if (activeRole) {
        setSelectedRoleId(activeRole.id);
        setDraftPermCodes(new Set(map[activeRole.id] ?? []));
      }
    } catch (err) {
      setBranches([]);
      setRoles([]);
      setPermissions([]);
      setUsers([]);
      setRolePermMap({});
      setNotice({
        type: "err",
        text: err instanceof Error
          ? `Không thể tải dữ liệu phân quyền: ${err.message}`
          : "Không thể tải dữ liệu phân quyền từ Supabase.",
      });
    } finally {
      setLoading(false);
    }
  }, [configured, newBranchId, newRoleId, selectedRoleId]);

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured]);

  const handleSelectRole = (roleId: string) => {
    setSelectedRoleId(roleId);
    setDraftPermCodes(new Set(rolePermMap[roleId] ?? []));
    setNotice(null);
  };

  const toggleDraftPerm = (code: string) => {
    if (!canEdit) return;
    setDraftPermCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newEmail,
          password: newPassword,
          fullName: newFullName,
          branchId: newBranchId || null,
          roleId: newRoleId || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Tạo tài khoản thất bại." });
        return;
      }
      setNewEmail("");
      setNewPassword("");
      setNewFullName("");
      setNotice({ type: "ok", text: "Đã tạo tài khoản nhân viên mới thành công." });
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error
          ? `Không thể tạo tài khoản: ${err.message}`
          : "Không thể tạo tài khoản nhân viên.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (
    userId: string,
    patch: { role_id?: string | null; branch_id?: string | null; is_active?: boolean }
  ) => {
    if (!canEdit) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("user_profiles")
        .update(patch)
        .eq("id", userId)
        .select("id")
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error("Không tìm thấy tài khoản cần cập nhật.");
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, ...patch } : u)));
      setNotice({ type: "ok", text: "Đã cập nhật phân quyền tài khoản." });
      await refreshAuth();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error
          ? `Không thể cập nhật tài khoản: ${err.message}`
          : "Không thể cập nhật phân quyền tài khoản.",
      });
    }
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingRoleId ? !canEdit : !canCreate) return;
    setNotice(null);
    const code = newRoleCode.trim().toUpperCase().replace(/\s+/g, "_");
    const name = newRoleName.trim();
    if (!code || !name) return;

    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (editingRoleId) {
        const { data, error } = await supabase
          .from("roles")
          .update({
            name,
            description: newRoleDesc.trim() || null,
          })
          .eq("id", editingRoleId)
          .select("id")
          .maybeSingle();
        if (error) {
          setNotice({ type: "err", text: error.message });
          return;
        }
        if (!data) {
          setNotice({ type: "err", text: "Không tìm thấy vai trò cần cập nhật." });
          return;
        }
        setNotice({ type: "ok", text: `Đã cập nhật vai trò: ${code}` });
        setEditingRoleId(null);
        setNewRoleCode("");
        setNewRoleName("");
        setNewRoleDesc("");
        await loadData();
      } else {
        const { data, error } = await supabase
          .from("roles")
          .insert({
            code,
            name,
            description: newRoleDesc.trim() || null,
            is_system: false,
          })
          .select("id")
          .single();

        if (error) {
          setNotice({ type: "err", text: error.message });
          return;
        }
        setNewRoleCode("");
        setNewRoleName("");
        setNewRoleDesc("");
        setNotice({ type: "ok", text: `Đã tạo vai trò mới: ${code}` });
        await loadData();
        if (data?.id) {
          setSelectedRoleId(data.id);
          setDraftPermCodes(new Set());
        }
      }
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error
          ? `Không thể lưu vai trò: ${err.message}`
          : "Không thể lưu vai trò.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = async (role: RoleRow) => {
    if (!canDelete || role.is_system) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("roles")
        .delete()
        .eq("id", role.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Không tìm thấy vai trò cần xóa.");
      setNotice({ type: "ok", text: `Đã xóa vai trò ${role.code}` });
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error
          ? `Không thể xóa vai trò ${role.code}: ${err.message}`
          : `Không thể xóa vai trò ${role.code}.`,
      });
    }
  };

  const handleSaveRolePermissions = async () => {
    if (!canEdit || !selectedRoleId) return;
    const selectedRole = roles.find((r) => r.id === selectedRoleId);
    if (!selectedRole) return;

    setNotice(null);
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const existing = rolePermMap[selectedRoleId] ?? new Set<string>();

      const toAdd = Array.from(draftPermCodes).filter((c) => !existing.has(c));
      const toRemove = Array.from(existing).filter((c) => !draftPermCodes.has(c));

      if (toRemove.length > 0) {
        const idsToRemove = toRemove
          .map((c) => permIdByCode.get(c))
          .filter((id): id is string => Boolean(id));
        if (idsToRemove.length !== toRemove.length) {
          throw new Error("Không tìm thấy mã quyền cần gỡ trong dữ liệu hiện tại.");
        }
        const { data: deleted, error: delErr } = await supabase
          .from("role_permissions")
          .delete()
          .eq("role_id", selectedRoleId)
          .in("permission_id", idsToRemove)
          .select("permission_id");
        if (delErr) throw delErr;
        if (deleted.length !== idsToRemove.length) {
          throw new Error("Không thể xóa đầy đủ các quyền đã bỏ chọn.");
        }
      }

      if (toAdd.length > 0) {
        const rows = toAdd
          .map((c) => permIdByCode.get(c))
          .filter((id): id is string => Boolean(id))
          .map((permission_id) => ({ role_id: selectedRoleId, permission_id }));
        const { data: inserted, error: insErr } = await supabase
          .from("role_permissions")
          .insert(rows)
          .select("permission_id");
        if (insErr) throw insErr;
        if (inserted.length !== rows.length) {
          throw new Error("Không thể lưu đầy đủ các quyền đã chọn.");
        }
      }

      setRolePermMap((prev) => ({
        ...prev,
        [selectedRoleId]: new Set(draftPermCodes),
      }));
      setNotice({
        type: "ok",
        text: `Đã lưu ${draftPermCodes.size} quyền cho vai trò ${selectedRole.code}.`,
      });
      await refreshAuth();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Lỗi lưu ma trận quyền.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (!configured) {
    return (
      <div className="rounded border border-amber-300 bg-amber-50 p-4 text-xs text-amber-800">
        Vui lòng cấu hình <code>.env.local</code> để sử dụng quản lý tài khoản và phân quyền thật trên Supabase.
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded border border-slate-300 bg-white p-6 text-center">
        <Lock className="mb-2 h-8 w-8 text-rose-500" />
        <h3 className="text-sm font-bold text-slate-800">Không có quyền truy cập</h3>
        <p className="mt-1 text-xs text-slate-500">
          Tài khoản của bạn chưa được cấp quyền <code>system.view</code>. Vui lòng liên hệ Admin.
        </p>
      </div>
    );
  }

  const selectedRole = roles.find((r) => r.id === selectedRoleId);

  return (
    <div className="flex h-full flex-col rounded border border-slate-300 bg-white shadow-sm">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex items-center gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#1e3a5f]">
              1.2 Tài khoản &amp; Phân quyền chi tiết (RBAC)
            </h2>
            <p className="text-[11px] text-slate-500">
              Dữ liệu trực tiếp từ Supabase · RLS thực thi ở PostgreSQL
            </p>
          </div>
          <div className="ml-2 flex rounded border border-slate-300 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSubTab("users")}
              className={cn(
                "flex items-center gap-1 rounded px-2.5 py-1 font-medium",
                subTab === "users"
                  ? "bg-[#1e3a5f] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              )}
            >
              <Users className="h-3.5 w-3.5" />
              Tài khoản ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("roles")}
              className={cn(
                "flex items-center gap-1 rounded px-2.5 py-1 font-medium",
                subTab === "roles"
                  ? "bg-[#1e3a5f] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              )}
            >
              <Shield className="h-3.5 w-3.5" />
              Vai trò &amp; Quyền ({roles.length})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadData()}
            className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs hover:bg-slate-100"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            Tải lại
          </button>
          <button
            type="button"
            disabled={!canExport}
            title={canExport ? "Xuất Excel" : "Cần quyền system.export"}
            onClick={() => {
              const rows = users.map((u) => ({
                Email: u.email,
                "Họ tên": u.full_name,
                "Chi nhánh": branches.find((b) => b.id === u.branch_id)?.name ?? "",
                "Vai trò": roles.find((r) => r.id === u.role_id)?.code ?? "",
                "Trạng thái": u.is_active ? "Hoạt động" : "Khóa",
              }));
              exportRowsToExcel(rows, "danh-sach-tai-khoan-rbac");
            }}
            className="flex h-7 items-center gap-1 rounded bg-emerald-600 px-2.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất Excel
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={cn(
            "mx-3 mt-2 rounded border px-3 py-1.5 text-xs",
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          )}
        >
          {notice.text}
        </div>
      )}

      {/* SUB-TAB 1: QUẢN LÝ TÀI KHOẢN */}
      {subTab === "users" && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3">
          {canCreate && (
            <form
              onSubmit={handleCreateUser}
              className="rounded border border-slate-200 bg-slate-50 p-3"
            >
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#1e3a5f]">
                <UserPlus className="h-3.5 w-3.5" />
                Tạo tài khoản nhân viên mới (cần SUPABASE_SERVICE_ROLE_KEY trong .env.local)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email *"
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mật khẩu (>=6) *"
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="Họ tên *"
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
                />
                <select
                  value={newBranchId}
                  onChange={(e) => setNewBranchId(e.target.value)}
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} - {b.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newRoleId}
                  onChange={(e) => setNewRoleId(e.target.value)}
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} - {r.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex h-7 items-center justify-center gap-1 rounded bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tạo tài khoản
                </button>
              </div>
            </form>
          )}

          <div className="overflow-auto rounded border border-slate-300">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-[#eaf0f7] text-[#1e3a5f]">
                <tr>
                  <th className="border-r border-b border-slate-300 px-2 py-1.5 text-left">Email</th>
                  <th className="border-r border-b border-slate-300 px-2 py-1.5 text-left">Họ tên</th>
                  <th className="w-48 border-r border-b border-slate-300 px-2 py-1.5 text-left">Chi nhánh</th>
                  <th className="w-52 border-r border-b border-slate-300 px-2 py-1.5 text-left">Vai trò (Role)</th>
                  <th className="w-28 border-b border-slate-300 px-2 py-1.5 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      Chưa có tài khoản nào.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="border-b border-slate-200 hover:bg-blue-50/40">
                      <td className="border-r border-slate-200 px-2 py-1.5 font-mono">
                        {u.email}
                      </td>
                      <td className="border-r border-slate-200 px-2 py-1.5 font-medium">
                        {u.full_name}
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-1">
                        <select
                          disabled={!canEdit}
                          value={u.branch_id ?? ""}
                          onChange={(e) =>
                            void handleUpdateUser(u.id, {
                              branch_id: e.target.value || null,
                            })
                          }
                          className="h-7 w-full rounded border border-slate-300 bg-white px-1.5 text-xs disabled:bg-slate-100"
                        >
                          <option value="">-- Chưa gán --</option>
                          {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.code} - {b.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-1">
                        <select
                          disabled={!canEdit}
                          value={u.role_id ?? ""}
                          onChange={(e) =>
                            void handleUpdateUser(u.id, {
                              role_id: e.target.value || null,
                            })
                          }
                          className="h-7 w-full rounded border border-slate-300 bg-white px-1.5 text-xs font-medium disabled:bg-slate-100"
                        >
                          <option value="">-- Chưa gán --</option>
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.code} - {r.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1 text-center">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() =>
                            void handleUpdateUser(u.id, { is_active: !u.is_active })
                          }
                          className={cn(
                            "rounded border px-2 py-0.5 text-[10px] font-semibold disabled:cursor-not-allowed disabled:opacity-60",
                            u.is_active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-rose-200 bg-rose-50 text-rose-700"
                          )}
                        >
                          {u.is_active ? "HOẠT ĐỘNG" : "ĐÃ KHÓA"}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: QUẢN LÝ VAI TRÒ & MA TRẬN QUYỀN */}
      {subTab === "roles" && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-auto p-3 lg:grid-cols-12">
          {/* Cột trái: Danh sách vai trò + tạo mới */}
          <div className="flex flex-col gap-2 lg:col-span-4">
            {(canCreate || (editingRoleId && canEdit)) && (
              <form
                onSubmit={handleSaveRole}
                className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1e3a5f]">
                    {editingRoleId ? `Sửa vai trò ${newRoleCode}` : "Tạo vai trò mới"}
                  </span>
                  {editingRoleId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRoleId(null);
                        setNewRoleCode("");
                        setNewRoleName("");
                        setNewRoleDesc("");
                      }}
                      className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 hover:text-slate-800"
                    >
                      <X className="h-3 w-3" /> Hủy
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingRoleId)}
                    value={newRoleCode}
                    onChange={(e) => setNewRoleCode(e.target.value)}
                    placeholder="Mã (VD: MANAGER)"
                    className="h-7 rounded border border-slate-300 bg-white px-2 font-mono text-xs uppercase disabled:bg-slate-100"
                  />
                  <input
                    type="text"
                    required
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    placeholder="Tên vai trò *"
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
                  />
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newRoleDesc}
                    onChange={(e) => setNewRoleDesc(e.target.value)}
                    placeholder="Mô tả ngắn..."
                    className="h-7 flex-1 rounded border border-slate-300 bg-white px-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-7 rounded bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {editingRoleId ? "Lưu" : "Thêm"}
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-auto rounded border border-slate-300">
              {roles.map((r) => {
                const isSelected = r.id === selectedRoleId;
                const count = rolePermMap[r.id]?.size ?? 0;
                return (
                  <div
                    key={r.id}
                    onClick={() => handleSelectRole(r.id)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between border-b border-slate-200 px-2.5 py-2 text-xs last:border-b-0",
                      isSelected
                        ? "bg-blue-50 text-blue-900"
                        : "bg-white hover:bg-slate-50"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold">{r.code}</span>
                        <span className="truncate font-medium">— {r.name}</span>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {r.is_system ? "Hệ thống" : "Tùy chỉnh"} · {count} quyền
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {canEdit && (
                        <button
                          type="button"
                          title="Sửa tên/mô tả vai trò"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingRoleId(r.id);
                            setNewRoleCode(r.code);
                            setNewRoleName(r.name);
                            setNewRoleDesc(r.description ?? "");
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-blue-100 hover:text-blue-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {!r.is_system && canDelete && (
                        <button
                          type="button"
                          title="Xóa vai trò"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteRole(r);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cột phải: Ma trận quyền của các phân hệ đang trong phạm vi */}
          <div className="flex flex-col rounded border border-slate-300 lg:col-span-8">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex items-center gap-2 text-xs">
                <CheckSquare className="h-4 w-4 text-blue-600" />
                <span>
                  Quyền của vai trò:{" "}
                  <strong className="font-mono text-[#1e3a5f]">
                    {selectedRole ? `${selectedRole.code} (${selectedRole.name})` : "-"}
                  </strong>
                </span>
              </div>
              {canEdit && selectedRole && selectedRole.code !== "ADMIN" && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveRolePermissions()}
                  className="flex h-7 items-center gap-1 rounded bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Lưu ma trận quyền
                </button>
              )}
              {selectedRole?.code === "ADMIN" && (
                <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  ADMIN luôn có toàn quyền
                </span>
              )}
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse text-xs">
                <thead className="bg-[#eaf0f7] text-[#1e3a5f]">
                  <tr>
                    <th className="border-r border-b border-slate-300 px-2.5 py-1.5 text-left">
                      Phân hệ
                    </th>
                    {PERMISSION_ACTIONS.map((act) => (
                      <th
                        key={act.key}
                        className="w-20 border-r border-b border-slate-300 px-2 py-1.5 text-center last:border-r-0"
                      >
                        {act.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSION_MODULES.map((mod) => (
                    <tr key={mod.id} className="border-b border-slate-200 hover:bg-blue-50/40">
                      <td className="border-r border-slate-200 px-2.5 py-1.5 font-medium">
                        {mod.label}
                      </td>
                      {PERMISSION_ACTIONS.map((act) => {
                        const code = permCode(mod.id, act.key);
                        const checked =
                          selectedRole?.code === "ADMIN" || draftPermCodes.has(code);
                        const disabled =
                          !canEdit || !selectedRole || selectedRole.code === "ADMIN";
                        return (
                          <td
                            key={code}
                            className="border-r border-slate-200 px-2 py-1.5 text-center last:border-r-0"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => toggleDraftPerm(code)}
                              title={code}
                              className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 disabled:cursor-not-allowed"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
