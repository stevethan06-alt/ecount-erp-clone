"use client";

import React from "react";

export type WarehouseGroup = "MAIN" | "TRANSFER" | "PROJECT";
export type WarehouseGroupFilter = "ALL" | WarehouseGroup;

export const WAREHOUSE_GROUP_FILTERS: {
  value: WarehouseGroupFilter;
  label: string;
}[] = [
  { value: "ALL", label: "Tất cả kho" },
  { value: "MAIN", label: "Kho chính" },
  { value: "TRANSFER", label: "Trung chuyển" },
  { value: "PROJECT", label: "Dự án" },
];

const GROUP_LABELS: Record<WarehouseGroup, string> = {
  MAIN: "Kho chính",
  TRANSFER: "Trung chuyển",
  PROJECT: "Dự án",
};

const GROUP_CLASSES: Record<WarehouseGroup, string> = {
  MAIN: "border-indigo-200 bg-indigo-50 text-indigo-800",
  TRANSFER: "border-amber-300 bg-amber-100 text-amber-900",
  PROJECT: "border-violet-200 bg-violet-50 text-violet-800",
};

export function getWarehouseGroup(code: string | null | undefined): WarehouseGroup {
  const normalizedCode = code?.trim().toUpperCase() ?? "";
  if (normalizedCode.startsWith("K-TC-")) return "TRANSFER";
  if (normalizedCode.startsWith("K-DA")) return "PROJECT";
  return "MAIN";
}

export function WarehouseGroupBadge({
  code,
  transitAlert = false,
}: {
  code: string;
  transitAlert?: boolean;
}) {
  const group = getWarehouseGroup(code);
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${GROUP_CLASSES[group]}`}
    >
      {transitAlert && group === "TRANSFER"
        ? "ĐANG TRUNG CHUYỂN"
        : GROUP_LABELS[group]}
    </span>
  );
}
