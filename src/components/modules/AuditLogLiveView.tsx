"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { RefreshCw } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type AuditLogDbRow = Database["public"]["Tables"]["audit_logs"]["Row"];

export function AuditLogLiveView() {
  const { configured, hasPermission } = useAuth();
  const [rows, setRows] = useState<AuditLogDbRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const canExport = hasPermission("system.export");

  const loadRows = useCallback(async () => {
    if (!configured) {
      setRows([]);
      setErrorMessage("Supabase chưa được cấu hình; không thể tải nhật ký hệ thống.");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      setRows(data ?? []);
      setErrorMessage(null);
    } catch (error) {
      setRows([]);
      setErrorMessage(
        error instanceof Error
          ? `Không tải được nhật ký hệ thống: ${error.message}`
          : "Không tải được nhật ký hệ thống từ Supabase."
      );
    } finally {
      setLoading(false);
    }
  }, [configured]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const columns: ColumnDef<AuditLogDbRow, unknown>[] = [
    { accessorKey: "id", header: "ID" },
    {
      accessorKey: "created_at",
      header: "Thời gian",
      cell: ({ getValue }) => {
        const val = String(getValue() ?? "");
        const d = new Date(val);
        return Number.isNaN(d.getTime()) ? val : d.toLocaleString("vi-VN");
      },
    },
    { accessorKey: "action", header: "Hành động" },
    { accessorKey: "entity_type", header: "Bảng dữ liệu" },
    { accessorKey: "entity_code", header: "Mã đối tượng" },
    {
      accessorKey: "new_data",
      header: "Dữ liệu ghi nhận",
      cell: ({ getValue }) => {
        const val = getValue();
        return val ? (
          <span className="max-w-xs truncate font-mono text-[11px] text-slate-600">
            {JSON.stringify(val)}
          </span>
        ) : (
          "—"
        );
      },
    },
  ];

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2">
      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          {errorMessage}
        </div>
      )}
      <div className="min-h-0 min-w-0 flex-1">
        <ErpDataTable
          title="1.3 Nhật ký hệ thống (Audit Log)"
          subtitle="Dữ liệu append-only trực tiếp từ bảng public.audit_logs trên Supabase"
          data={rows}
          columns={columns}
          exportFileName="audit-log"
          canExport={canExport}
          toolbarExtra={
            <button
              type="button"
              onClick={() => void loadRows()}
              disabled={loading}
              className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Tải lại
            </button>
          }
        />
      </div>
    </div>
  );
}
