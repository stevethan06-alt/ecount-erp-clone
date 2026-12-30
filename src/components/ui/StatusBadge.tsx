"use client";

import React from "react";
import { getStatusBadgeMeta } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DocStatus } from "@/types/erp";

export function StatusBadge({
  status,
  className,
}: {
  status: DocStatus | string;
  className?: string;
}) {
  const meta = getStatusBadgeMeta(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide",
        meta.className,
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          status === "APPROVED" || status === "ACTIVE"
            ? "bg-emerald-500"
            : status === "DRAFT" || status === "INACTIVE"
              ? "bg-slate-400"
              : status === "SUBMITTED" || status === "PENDING"
                ? "bg-amber-500"
                : status === "REJECTED" || status === "CANCELLED"
                  ? "bg-rose-500"
                  : "bg-slate-400"
        )}
      />
      {meta.label}
    </span>
  );
}
