"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, Mail, ShieldCheck, UserPlus } from "lucide-react";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const configured = isSupabaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!configured) {
      setError("Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / ANON_KEY trong .env.local.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "login") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        router.push("/");
        router.refresh();
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() || email.split("@")[0] },
          },
        });
        if (signUpError) {
          setError(signUpError.message);
          return;
        }
        if (data.session) {
          router.push("/");
          router.refresh();
        } else {
          setInfo(
            "Đăng ký thành công! Vui lòng kiểm tra email xác nhận (hoặc tắt Confirm Email trong Supabase Auth để đăng nhập ngay)."
          );
          setMode("login");
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#152b47] p-4">
      <div className="w-full max-w-md overflow-hidden rounded-md border border-slate-600 bg-white shadow-2xl">
        <div className="bg-[#1e3a5f] px-6 py-5 text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-blue-300" />
            <div>
              <h1 className="text-lg font-bold tracking-wide">ECOUNT ERP Clone</h1>
              <p className="text-xs text-blue-200">
                Đăng nhập hệ thống quản trị nội bộ (Supabase Auth + RBAC)
              </p>
            </div>
          </div>
        </div>

        <div className="p-6">
          <div className="mb-4 grid grid-cols-2 rounded border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setInfo(null);
              }}
              className={`rounded py-1.5 transition-colors ${
                mode === "login"
                  ? "bg-white text-[#1e3a5f] shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
                setInfo(null);
              }}
              className={`rounded py-1.5 transition-colors ${
                mode === "signup"
                  ? "bg-white text-[#1e3a5f] shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Đăng ký tài khoản
            </button>
          </div>

          {error && (
            <div className="mb-3 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {info && (
            <div className="mb-3 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "signup" && (
              <label className="block text-xs font-medium text-slate-700">
                Họ và tên
                <div className="relative mt-1">
                  <UserPlus className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nguyễn Văn An"
                    className="h-9 w-full rounded border border-slate-300 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </label>
            )}

            <label className="block text-xs font-medium text-slate-700">
              Email công việc
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@company.com"
                  className="h-9 w-full rounded border border-slate-300 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Mật khẩu
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="h-9 w-full rounded border border-slate-300 pr-3 pl-8 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {submitting
                ? "Đang xử lý..."
                : mode === "login"
                  ? "Đăng nhập vào ERP"
                  : "Tạo tài khoản"}
            </button>
          </form>

          <p className="mt-4 rounded border border-blue-100 bg-blue-50 px-3 py-2 text-[11px] text-blue-800">
            <strong>Lưu ý bảo mật:</strong> Tài khoản đầu tiên đăng ký vào hệ thống
            sẽ tự động nhận vai trò <code>ADMIN</code> (chi nhánh HQ). Các tài khoản
            sau mặc định là <code>VIEWER</code> cho tới khi Admin gán vai trò tại
            phân hệ <strong>Hệ thống &amp; Phân quyền</strong>.
          </p>
        </div>
      </div>
    </div>
  );
}
