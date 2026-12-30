"use client";

import React, { useMemo, useRef, useState } from "react";
import { Plus, Save, Trash2, CheckCircle2 } from "lucide-react";
import { MOCK_ITEMS } from "@/data/mockData";
import { formatCurrency } from "@/lib/format";
import type { EntryGridLine, Item } from "@/types/erp";

const EDITABLE_COLS = ["itemCode", "qty", "unitPrice", "vatRate", "note"] as const;
type EditableCol = (typeof EDITABLE_COLS)[number];

function createBlankLine(seq: number): EntryGridLine {
  return {
    id: `line-${Date.now()}-${seq}`,
    itemCode: "",
    itemName: "",
    unit: "",
    qty: 1,
    unitPrice: 0,
    vatRate: 10,
    note: "",
  };
}

interface ErpEntryGridProps {
  title: string;
  docPrefix: string;
  priceMode?: "purchase" | "sale";
  headerExtra?: React.ReactNode;
  canCreate?: boolean;
  canApprove?: boolean;
}

export function ErpEntryGrid({
  title,
  docPrefix,
  priceMode = "sale",
  headerExtra,
  canCreate = true,
  canApprove = true,
}: ErpEntryGridProps) {
  const [docDate, setDocDate] = useState("2026-12-30");
  const [docNo, setDocNo] = useState(`${docPrefix}-202612-009`);
  const [docNote, setDocNote] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lines, setLines] = useState<EntryGridLine[]>([
    createBlankLine(1),
    createBlankLine(2),
    createBlankLine(3),
  ]);
  const [activeSuggestRow, setActiveSuggestRow] = useState<number | null>(null);
  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const registerRef = (row: number, col: EditableCol) => (el: HTMLInputElement | null) => {
    cellRefs.current[`${row}:${col}`] = el;
  };

  const focusCell = (row: number, col: EditableCol) => {
    requestAnimationFrame(() => {
      const target = cellRefs.current[`${row}:${col}`];
      if (target) {
        target.focus();
        target.select();
      }
    });
  };

  const addLine = () => {
    setLines((prev) => [...prev, createBlankLine(prev.length + 1)]);
  };

  const removeLine = (index: number) => {
    setLines((prev) => {
      if (prev.length === 1) return [createBlankLine(1)];
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const applyItem = (rowIndex: number, item: Item) => {
    setLines((prev) =>
      prev.map((line, idx) =>
        idx === rowIndex
          ? {
              ...line,
              itemCode: item.code,
              itemName: item.name,
              unit: item.unit,
              unitPrice:
                priceMode === "purchase" ? item.purchasePrice : item.salePrice,
              vatRate: item.vatRate,
            }
          : line
      )
    );
    setActiveSuggestRow(null);
    focusCell(rowIndex, "qty");
  };

  const updateLine = (
    rowIndex: number,
    patch: Partial<EntryGridLine>
  ) => {
    setLines((prev) =>
      prev.map((line, idx) => (idx === rowIndex ? { ...line, ...patch } : line))
    );
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    col: EditableCol
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const colIdx = EDITABLE_COLS.indexOf(col);
      if (colIdx < EDITABLE_COLS.length - 1) {
        const nextCol = EDITABLE_COLS[colIdx + 1];
        if (nextCol) focusCell(rowIndex, nextCol);
      } else if (rowIndex < lines.length - 1) {
        focusCell(rowIndex + 1, "itemCode");
      } else {
        addLine();
        setTimeout(() => focusCell(rowIndex + 1, "itemCode"), 20);
      }
    }
  };

  const totals = useMemo(() => {
    return lines.reduce(
      (acc, line) => {
        if (!line.itemCode.trim()) return acc;
        const sub = line.qty * line.unitPrice;
        const tax = Math.round((sub * line.vatRate) / 100);
        return {
          qty: acc.qty + line.qty,
          subtotal: acc.subtotal + sub,
          tax: acc.tax + tax,
          grand: acc.grand + sub + tax,
        };
      },
      { qty: 0, subtotal: 0, tax: 0, grand: 0 }
    );
  }, [lines]);

  const handleSave = (targetStatus: "DRAFT" | "APPROVED") => {
    const validLines = lines.filter((l) => l.itemCode.trim().length > 0);
    if (validLines.length === 0) {
      setStatusMsg("Vui lòng nhập ít nhất 1 mã hàng trước khi lưu chứng từ.");
      return;
    }
    if (targetStatus === "DRAFT") {
      setStatusMsg(
        `Đã lưu nháp ${docNo} (${validLines.length} dòng) ở trạng thái DRAFT — chưa ghi sổ cái.`
      );
    } else {
      setStatusMsg(
        `Đã mô phỏng duyệt ${docNo} (APPROVED) — khi nối Supabase sẽ gọi RPC ghi stock_ledger / journal_entries trong 1 transaction.`
      );
    }
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-xs">
      {/* Header chứng từ */}
      <div className="sticky top-0 z-20 border-b border-slate-200 bg-white px-3 py-2">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#1e3a5f]">{title}</h2>
            <p className="text-[11px] text-slate-500">
              Dùng <strong>Tab / Enter</strong> để nhảy ô, gõ mã hoặc tên hàng để autocomplete. Enter ở ô cuối sẽ tự thêm dòng mới.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={addLine}
              className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm dòng
            </button>
            <button
              type="button"
              disabled={!canCreate}
              onClick={() => handleSave("DRAFT")}
              title={canCreate ? "Lưu nháp" : "Bạn không có quyền Thêm chứng từ"}
              className="flex h-7 items-center gap-1 rounded border border-amber-500 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              Lưu nháp (DRAFT)
            </button>
            <button
              type="button"
              disabled={!canApprove}
              onClick={() => handleSave("APPROVED")}
              title={canApprove ? "Lưu và duyệt" : "Bạn không có quyền Duyệt chứng từ"}
              className="flex h-7 items-center gap-1 rounded bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Lưu &amp; Duyệt
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Số chứng từ
            <input
              type="text"
              value={docNo}
              onChange={(e) => setDocNo(e.target.value)}
              className="h-7 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Ngày chứng từ
            <input
              type="date"
              value={docDate}
              onChange={(e) => setDocDate(e.target.value)}
              className="h-7 rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>
          {headerExtra}
          <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Diễn giải
            <input
              type="text"
              value={docNote}
              onChange={(e) => setDocNote(e.target.value)}
              placeholder="Ghi chú chứng từ..."
              className="h-7 rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>

        {statusMsg && (
          <div className="mt-2 rounded border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs text-blue-800">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Lưới nhập liệu dạng bảng tính */}
      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        <div className="w-full min-w-0 overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600">
            <tr>
              <th className="w-9 border-r border-b border-slate-300 px-1.5 py-1.5 text-center">#</th>
              <th className="w-36 border-r border-b border-slate-300 px-2 py-1.5 text-left">Mã hàng (Autocomplete)</th>
              <th className="min-w-[180px] border-r border-b border-slate-300 px-2 py-1.5 text-left">Tên hàng hóa</th>
              <th className="w-16 border-r border-b border-slate-300 px-2 py-1.5 text-center">ĐVT</th>
              <th className="w-24 border-r border-b border-slate-300 px-2 py-1.5 text-right">Số lượng</th>
              <th className="w-32 border-r border-b border-slate-300 px-2 py-1.5 text-right">Đơn giá</th>
              <th className="w-20 border-r border-b border-slate-300 px-2 py-1.5 text-right">VAT %</th>
              <th className="w-32 border-r border-b border-slate-300 px-2 py-1.5 text-right">Thành tiền</th>
              <th className="min-w-[150px] border-r border-b border-slate-300 px-2 py-1.5 text-left">Ghi chú</th>
              <th className="w-9 border-b border-slate-300 px-1 py-1.5 text-center">Xóa</th>
            </tr>
          </thead>

          <tbody>
            {lines.map((line, rowIndex) => {
              const query = line.itemCode.trim().toLowerCase();
              const suggestions =
                activeSuggestRow === rowIndex
                  ? MOCK_ITEMS.filter(
                      (it) =>
                        !query ||
                        it.code.toLowerCase().includes(query) ||
                        it.name.toLowerCase().includes(query)
                    )
                  : [];
              const lineAmount = line.qty * line.unitPrice;

              return (
                <tr key={line.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="border-r border-slate-200 px-1.5 py-1 text-center text-[11px] text-slate-400">
                    {rowIndex + 1}
                  </td>
                  <td className="relative border-r border-slate-200 p-0">
                    <input
                      ref={registerRef(rowIndex, "itemCode")}
                      type="text"
                      value={line.itemCode}
                      placeholder="VD: HH-001"
                      onFocus={() => setActiveSuggestRow(rowIndex)}
                      onBlur={() => setTimeout(() => setActiveSuggestRow(null), 150)}
                      onChange={(e) => {
                        updateLine(rowIndex, { itemCode: e.target.value });
                        setActiveSuggestRow(rowIndex);
                      }}
                      onKeyDown={(e) => handleKeyDown(e, rowIndex, "itemCode")}
                      className="h-7 w-full bg-transparent px-2 font-mono text-xs focus:bg-yellow-50 focus:outline-none"
                    />
                    {suggestions.length > 0 && (
                      <div className="absolute top-7 left-0 z-30 max-h-48 w-72 overflow-y-auto rounded border border-slate-300 bg-white shadow-lg">
                        {suggestions.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyItem(rowIndex, item);
                            }}
                            className="flex w-full items-center justify-between border-b border-slate-100 px-2 py-1.5 text-left text-xs hover:bg-blue-50"
                          >
                            <span className="truncate">
                              <strong className="font-mono text-blue-700">{item.code}</strong>{" "}
                              — {item.name}
                            </span>
                            <span className="ml-2 shrink-0 text-[10px] text-slate-500">
                              {item.unit}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="border-r border-slate-200 bg-slate-50/70 px-2 py-1 text-slate-700">
                    {line.itemName || <span className="text-slate-300">Tự điền theo mã</span>}
                  </td>
                  <td className="border-r border-slate-200 bg-slate-50/70 px-2 py-1 text-center text-slate-600">
                    {line.unit}
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <input
                      ref={registerRef(rowIndex, "qty")}
                      type="number"
                      min={0}
                      step="1"
                      value={line.qty}
                      onChange={(e) =>
                        updateLine(rowIndex, { qty: Number(e.target.value) || 0 })
                      }
                      onKeyDown={(e) => handleKeyDown(e, rowIndex, "qty")}
                      className="h-7 w-full bg-transparent px-2 text-right tabular-nums focus:bg-yellow-50 focus:outline-none"
                    />
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <input
                      ref={registerRef(rowIndex, "unitPrice")}
                      type="number"
                      min={0}
                      step="1000"
                      value={line.unitPrice}
                      onChange={(e) =>
                        updateLine(rowIndex, {
                          unitPrice: Number(e.target.value) || 0,
                        })
                      }
                      onKeyDown={(e) => handleKeyDown(e, rowIndex, "unitPrice")}
                      className="h-7 w-full bg-transparent px-2 text-right tabular-nums focus:bg-yellow-50 focus:outline-none"
                    />
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <input
                      ref={registerRef(rowIndex, "vatRate")}
                      type="number"
                      min={0}
                      max={100}
                      value={line.vatRate}
                      onChange={(e) =>
                        updateLine(rowIndex, {
                          vatRate: Number(e.target.value) || 0,
                        })
                      }
                      onKeyDown={(e) => handleKeyDown(e, rowIndex, "vatRate")}
                      className="h-7 w-full bg-transparent px-2 text-right tabular-nums focus:bg-yellow-50 focus:outline-none"
                    />
                  </td>
                  <td className="border-r border-slate-200 bg-slate-50/70 px-2 py-1 text-right font-medium tabular-nums text-slate-800">
                    {formatCurrency(lineAmount)}
                  </td>
                  <td className="border-r border-slate-200 p-0">
                    <input
                      ref={registerRef(rowIndex, "note")}
                      type="text"
                      value={line.note}
                      onChange={(e) => updateLine(rowIndex, { note: e.target.value })}
                      onKeyDown={(e) => handleKeyDown(e, rowIndex, "note")}
                      placeholder="..."
                      className="h-7 w-full bg-transparent px-2 text-xs focus:bg-yellow-50 focus:outline-none"
                    />
                  </td>
                  <td className="px-1 py-1 text-center">
                    <button
                      type="button"
                      onClick={() => removeLine(rowIndex)}
                      title="Xóa dòng"
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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

      {/* Footer tổng cộng */}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-6 border-t border-slate-200 bg-white px-4 py-2 text-xs shadow-[0_-2px_8px_rgb(15_23_42/4%)]">
        <div>
          Tổng SL: <strong className="tabular-nums">{totals.qty}</strong>
        </div>
        <div>
          Tiền hàng: <strong className="tabular-nums">{formatCurrency(totals.subtotal)}</strong>
        </div>
        <div>
          Thuế GTGT: <strong className="tabular-nums">{formatCurrency(totals.tax)}</strong>
        </div>
        <div className="text-sm font-semibold text-slate-800">
          Tổng cộng: <strong className="tabular-nums">{formatCurrency(totals.grand)} đ</strong>
        </div>
      </div>
    </div>
  );
}
