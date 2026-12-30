"use client";

import React, { useMemo, useState } from "react";
import {
  type ColumnDef,
  type SortingState,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  Columns3,
  Download,
  Search,
} from "lucide-react";
import { exportRowsToExcel } from "@/lib/excel";
import { cn } from "@/lib/utils";

interface ErpDataTableProps<T extends object> {
  title: string;
  subtitle?: string;
  data: T[];
  columns: ColumnDef<T, unknown>[];
  exportFileName: string;
  toolbarExtra?: React.ReactNode;
  canExport?: boolean;
}

export function ErpDataTable<T extends object>({
  title,
  subtitle,
  data,
  columns,
  exportFileName,
  toolbarExtra,
  canExport = true,
}: ErpDataTableProps<T>) {
  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [showColumnMenu, setShowColumnMenu] = useState(false);

  const table = useReactTable({
    data,
    columns,
    state: {
      globalFilter,
      sorting,
      columnVisibility,
    },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const visibleRowCount = table.getFilteredRowModel().rows.length;

  const isNumericColumn = (id: string, header: unknown) =>
    /(?:qty|quantity|amount|price|debit|credit|balance|total|value|count|vat|date|ngày|số lượng|tổng|tồn|giá|tiền|nợ|có|đơn giá|hạn mức|dòng nvl|\bsl\b)/i.test(
      `${id} ${typeof header === "string" ? header : ""}`
    );

  const exportRows = useMemo(() => {
    return table.getFilteredRowModel().rows.map((row) => {
      const record: Record<string, unknown> = {};
      row.getVisibleCells().forEach((cell) => {
        const colId = cell.column.id;
        if (colId === "actions") return;
        const header = cell.column.columnDef.header;
        const key = typeof header === "string" ? header : colId;
        record[key] = cell.getValue();
      });
      return record;
    });
  }, [table.getFilteredRowModel().rows, columnVisibility]);

  return (
    <div className="flex h-full min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-xs">
      {/* Header & Toolbar mật độ cao phong cách ECOUNT */}
      <div className="flex min-w-0 flex-col gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          {subtitle && (
            <p className="text-[11px] text-slate-500">{subtitle}</p>
          )}
        </div>

        <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder="Lọc nhanh dữ liệu..."
              className="h-8 w-52 max-w-[28vw] rounded-md border border-slate-200 bg-slate-50 pr-2 pl-7 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            {toolbarExtra}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnMenu((prev) => !prev)}
              className="flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Columns3 className="h-3.5 w-3.5" />
              Cột
            </button>

            {showColumnMenu && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowColumnMenu(false)}
                />
                <div className="absolute right-0 z-20 mt-1 w-48 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                  <div className="mb-1.5 border-b border-slate-200 pb-1 text-[11px] font-semibold text-slate-600">
                    Ẩn / Hiện cột
                  </div>
                  <div className="max-h-56 space-y-1 overflow-y-auto">
                    {table
                      .getAllLeafColumns()
                      .filter((column) => column.id !== "actions")
                      .map((column) => (
                        <label
                          key={column.id}
                          className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-xs hover:bg-slate-100"
                        >
                          <input
                            type="checkbox"
                            checked={column.getIsVisible()}
                            onChange={column.getToggleVisibilityHandler()}
                            className="h-3.5 w-3.5 rounded border-slate-300"
                          />
                          <span className="truncate">
                            {typeof column.columnDef.header === "string"
                              ? column.columnDef.header
                              : column.id}
                          </span>
                        </label>
                      ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={!canExport}
            title={canExport ? "Xuất file Excel (.xlsx)" : "Bạn không có quyền Xuất Excel"}
            onClick={() => exportRowsToExcel(exportRows, exportFileName)}
            className="flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất Excel
          </button>
        </div>
      </div>

      {/* Bảng dữ liệu */}
      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        <table className="w-full min-w-max border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                <th className="w-10 border-r border-b border-slate-200 px-3 py-2 text-center font-semibold">
                  #
                </th>
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    className={cn(
                      "border-b border-slate-200 px-3 py-2 font-semibold whitespace-nowrap",
                      header.id === "actions" &&
                        "sticky right-0 z-20 border-l border-l-slate-200 bg-slate-50",
                      isNumericColumn(header.column.id, header.column.columnDef.header) &&
                        "text-right"
                    )}
                  >
                    {header.isPlaceholder ? null : (
                      header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            "flex w-full items-center gap-1 hover:text-indigo-700",
                            isNumericColumn(header.column.id, header.column.columnDef.header)
                              ? "justify-end"
                              : "justify-between"
                          )}
                        >
                          <span>
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                          </span>
                          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-35" />
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )
                      )
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>

          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={table.getVisibleLeafColumns().length + 1}
                  className="px-4 py-10 text-center text-slate-500"
                >
                  Không có dữ liệu phù hợp bộ lọc.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row, index) => (
                <tr
                  key={row.id}
                  className="group border-b border-slate-100 bg-white hover:bg-slate-50"
                >
                  <td className="border-r border-slate-100 px-3 py-2 text-center text-[11px] text-slate-400">
                    {index + 1}
                  </td>
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={cn(
                        "px-3 py-2 whitespace-nowrap",
                        cell.column.id === "actions" &&
                          "sticky right-0 z-[1] border-l border-l-slate-200 bg-white group-hover:bg-slate-50",
                        isNumericColumn(cell.column.id, cell.column.columnDef.header) &&
                          "text-right tabular-nums"
                      )}
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer tổng dòng */}
      <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
        <span>
          Hiển thị <strong>{visibleRowCount}</strong> / {data.length} dòng
        </span>
        <span>Chuẩn TanStack Table · Xuất .xlsx bằng SheetJS</span>
      </div>
    </div>
  );
}
