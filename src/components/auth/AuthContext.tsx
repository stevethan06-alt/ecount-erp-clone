"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

export interface UserAccessProfile {
  id: string;
  email: string;
  fullName: string;
  branchId: string | null;
  branchCode: string | null;
  branchName: string | null;
  roleId: string | null;
  roleCode: string | null;
  roleName: string | null;
  isActive: boolean;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  profile: UserAccessProfile | null;
  permissions: Set<string>;
  isAdmin: boolean;
  hasPermission: (code: string) => boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [loading, setLoading] = useState(configured);
  const [profile, setProfile] = useState<UserAccessProfile | null>(null);
  const [permissions, setPermissions] = useState<Set<string>>(new Set());

  const loadAccess = useCallback(async () => {
    if (!configured) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setProfile(null);
        setPermissions(new Set());
        setLoading(false);
        return;
      }

      const { data: profData, error: profError } = await supabase
        .from("user_profiles")
        .select(
          "id, email, full_name, is_active, branch_id, role_id, branches(code, name), roles(code, name)"
        )
        .eq("id", user.id)
        .maybeSingle();

      if (profError || !profData) {
        setProfile({
          id: user.id,
          email: user.email ?? "",
          fullName: user.email?.split("@")[0] ?? "User",
          branchId: null,
          branchCode: null,
          branchName: null,
          roleId: null,
          roleCode: null,
          roleName: null,
          isActive: true,
        });
        setPermissions(new Set());
        setLoading(false);
        return;
      }

      const branchRel = Array.isArray(profData.branches)
        ? profData.branches[0]
        : profData.branches;
      const roleRel = Array.isArray(profData.roles)
        ? profData.roles[0]
        : profData.roles;

      setProfile({
        id: profData.id,
        email: profData.email,
        fullName: profData.full_name,
        branchId: profData.branch_id,
        branchCode: branchRel?.code ?? null,
        branchName: branchRel?.name ?? null,
        roleId: profData.role_id,
        roleCode: roleRel?.code ?? null,
        roleName: roleRel?.name ?? null,
        isActive: profData.is_active,
      });

      if (profData.role_id && profData.is_active) {
        const { data: permRows } = await supabase
          .from("role_permissions")
          .select("permissions(code)")
          .eq("role_id", profData.role_id);

        const codes = new Set<string>();
        (permRows ?? []).forEach((row) => {
          const p = Array.isArray(row.permissions)
            ? row.permissions[0]
            : row.permissions;
          if (p?.code) codes.add(p.code);
        });
        setPermissions(codes);
      } else {
        setPermissions(new Set());
      }
    } finally {
      setLoading(false);
    }
  }, [configured]);

  useEffect(() => {
    void loadAccess();

    if (!configured) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "TOKEN_REFRESHED") {
        void loadAccess();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [configured, loadAccess]);

  const isAdmin = useMemo(() => {
    if (!configured) return true;
    return Boolean(profile?.isActive && profile?.roleCode === "ADMIN");
  }, [configured, profile]);

  const hasPermission = useCallback(
    (code: string) => {
      if (!configured) return true;
      if (!profile?.isActive) return false;
      if (profile.roleCode === "ADMIN") return true;
      return permissions.has(code);
    },
    [configured, profile, permissions]
  );

  const signOut = useCallback(async () => {
    if (!configured) return;
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    setProfile(null);
    setPermissions(new Set());
    router.push("/login");
    router.refresh();
  }, [configured, router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured,
      loading,
      profile,
      permissions,
      isAdmin,
      hasPermission,
      refresh: loadAccess,
      signOut,
    }),
    [configured, loading, profile, permissions, isAdmin, hasPermission, loadAccess, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth phải được gọi bên trong AuthProvider.");
  }
  return ctx;
}
