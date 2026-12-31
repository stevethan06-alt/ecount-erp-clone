"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type BomRow = Database["public"]["Tables"]["boms"]["Row"];
type BomLineRow = Database["public"]["Tables"]["bom_lines"]["Row"];
type ProductRow = Database["public"]["Tables"]["items"]["Row"];

interface BomListRow extends BomRow {
  finished_item_code: string;
  finished_item_name: string;
  line_count: number;
}

interface BomDraftLine {
  key: string;
  id?: string;
  lineNo?: number;
  materialItemId: string;
  materialCode: string;
  unit: string;
  qtyRequired: string;
  scrapRate: string;
  note: string;
}

type LineInput = "materialCode" | "qtyRequired" | "scrapRate" | "note";
const LINE_INPUTS: LineInput[] = [
  "materialCode",
  "qtyRequired",
  "scrapRate",
  "note",
];

function blankLine(): BomDraftLine {
  return {
    key: crypto.randomUUID(),
    materialItemId: "",
    materialCode: "",
    unit: "",
    qtyRequired: "1",
    scrapRate: "0",
    note: "",
  };
}

function inputClass(disabled: boolean): string {
  return `h-7 w-full rounded border border-slate-300 px-2 text-xs focus:border-blue-500 focus:outline-none ${
    disabled ? "bg-slate-100 text-slate-500" : "bg-white"
  }`;
}

export function BomManagementView() {
  const { configured, hasPermission } = useAuth();
  const [boms, setBoms] = useState<BomListRow[]>([]);
  const [bomLines, setBomLines] = useState<Record<string, BomLineRow[]>>({});
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [finishedItemId, setFinishedItemId] = useState("");
  const [version, setVersion] = useState("1.0");
  const [outputQty, setOutputQty] = useState("1");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<BomDraftLine[]>([blankLine()]);
  const [activeSuggestRow, setActiveSuggestRow] = useState<number | null>(null);
  const [productFilter, setProductFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const canCreate = configured && hasPermission("inventory.create");
  const canEdit = configured && hasPermission("inventory.edit");
  const canDelete = configured && hasPermission("inventory.delete");
  const canApprove =
    configured &&
    hasPermission("inventory.approve") &&
    hasPermission("inventory.edit");
  const canExport = configured && hasPermission("inventory.export");
  const canChangeForm = editingId ? canEdit : canCreate;

  const loadData = useCallback(async () => {
    if (!configured) {
      setLoading(false);
      setNotice({
        type: "err",
        text: "Supabase chưa được cấu hình; BOM không thể tải hoặc lưu dữ liệu.",
      });
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const [bomResult, lineResult, productResult] = await Promise.all([
        supabase.from("boms").select("*").order("code"),
        supabase.from("bom_lines").select("*").order("line_no"),
        supabase.from("items").select("*").order("code"),
      ]);
      if (bomResult.error) throw bomResult.error;
      if (lineResult.error) throw lineResult.error;
      if (productResult.error) throw productResult.error;

      const productRows = productResult.data ?? [];
      const productsById = new Map(productRows.map((item) => [item.id, item]));
      const linesByBom: Record<string, BomLineRow[]> = {};
      (lineResult.data ?? []).forEach((line) => {
        (linesByBom[line.bom_id] ??= []).push(line);
      });

      setProducts(productRows);
      setBomLines(linesByBom);
      setBoms(
        (bomResult.data ?? []).map((bom) => {
          const finished = productsById.get(bom.finished_item_id);
          return {
            ...bom,
            finished_item_code: finished?.code ?? "",
            finished_item_name: finished?.name ?? "",
            line_count: linesByBom[bom.id]?.length ?? 0,
          };
        })
      );
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error
            ? error.message
            : "Không thể tải dữ liệu BOM từ Supabase.",
      });
    } finally {
      setLoading(false);
    }
  }, [configured]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setCode("");
    setFinishedItemId("");
    setVersion("1.0");
    setOutputQty("1");
    setNote("");
    setLines([blankLine()]);
    setActiveSuggestRow(null);
  };

  const openNewForm = () => {
    if (!canCreate) return;
    resetForm();
    setFormOpen(true);
    setNotice(null);
  };

  const openEditForm = (bom: BomListRow) => {
    if (!canEdit) return;
    const finishedLines = bomLines[bom.id] ?? [];
    setEditingId(bom.id);
    setCode(bom.code);
    setFinishedItemId(bom.finished_item_id);
    setVersion(bom.version);
    setOutputQty(String(bom.output_qty));
    setNote(bom.name);
    setLines(
      finishedLines.length
        ? finishedLines.map((line) => {
            const product = products.find(
              (item) => item.id === line.material_item_id
            );
            return {
              key: line.id,
              id: line.id,
              lineNo: line.line_no,
              materialItemId: line.material_item_id,
              materialCode: product?.code ?? "",
              unit: product?.unit ?? "",
              qtyRequired: String(line.qty_required),
              scrapRate: String(line.scrap_rate),
              note: line.note ?? "",
            };
          })
        : [blankLine()]
    );
    setFormOpen(true);
    setNotice(null);
  };

  const updateLine = (index: number, patch: Partial<BomDraftLine>) => {
    setLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line
      )
    );
  };

  const addLine = () => {
    if (!canCreate) return;
    setLines((current) => [...current, blankLine()]);
  };

  const removeLine = (index: number) => {
    const line = lines[index];
    if (line?.id && !canDelete) return;
    setLines((current) =>
      current.length === 1
        ? [blankLine()]
        : current.filter((_, lineIndex) => lineIndex !== index)
    );
  };

  const focusCell = (rowIndex: number, input: LineInput) => {
    requestAnimationFrame(() => {
      const target = cellRefs.current[`${rowIndex}:${input}`];
      target?.focus();
      target?.select();
    });
  };

  const registerCell =
    (rowIndex: number, input: LineInput) => (element: HTMLInputElement | null) => {
      cellRefs.current[`${rowIndex}:${input}`] = element;
    };

  const chooseMaterial = (rowIndex: number, product: ProductRow) => {
    updateLine(rowIndex, {
      materialItemId: product.id,
      materialCode: product.code,
      unit: product.unit,
    });
    setActiveSuggestRow(null);
    focusCell(rowIndex, "qtyRequired");
  };

  const onLineKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    input: LineInput
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();

    if (input === "materialCode" && activeSuggestRow === rowIndex) {
      const query = lines[rowIndex]?.materialCode.trim().toLowerCase() ?? "";
      const match = materialProducts.find(
        (item) =>
          item.code.toLowerCase().includes(query) ||
          item.name.toLowerCase().includes(query)
      );
      if (match) {
        chooseMaterial(rowIndex, match);
        return;
      }
    }

    const inputIndex = LINE_INPUTS.indexOf(input);
    if (inputIndex < LINE_INPUTS.length - 1) {
      focusCell(rowIndex, LINE_INPUTS[inputIndex + 1]);
    } else if (rowIndex < lines.length - 1) {
      focusCell(rowIndex + 1, "materialCode");
    } else {
      addLine();
      window.setTimeout(
        () => focusCell(rowIndex + 1, "materialCode"),
        0
      );
    }
  };

  const materialProducts = useMemo(
    () =>
      products.filter(
        (item) =>
          item.is_active &&
          ["RAW_MATERIAL", "SEMI_FINISHED", "GOODS"].includes(item.item_type)
      ),
    [products]
  );
  const finishedProducts = useMemo(
    () =>
      products.filter(
        (item) => item.is_active && item.item_type === "FINISHED"
      ),
    [products]
  );

  const filteredBoms = useMemo(
    () =>
      boms.filter(
        (bom) =>
          (!productFilter || bom.finished_item_id === productFilter) &&
          (statusFilter === "ALL" ||
            (statusFilter === "ACTIVE" ? bom.is_active : !bom.is_active))
      ),
    [boms, productFilter, statusFilter]
  );

  const saveBom = async (event: React.FormEvent) => {
    event.preventDefault();
    if (editingId ? !canEdit : !canCreate) return;
    setNotice(null);

    const normalizedCode = code.trim().toUpperCase();
    const output = Number(outputQty);
    const completedLines = lines.filter(
      (line) => line.materialItemId || line.materialCode.trim()
    );
    if (
      !normalizedCode ||
      !finishedProducts.some((item) => item.id === finishedItemId) ||
      !version.trim() ||
      !Number.isFinite(output) ||
      output <= 0
    ) {
      setNotice({
        type: "err",
        text: "Vui lòng nhập mã BOM, thành phẩm, phiên bản và số lượng đầu ra hợp lệ.",
      });
      return;
    }
    if (completedLines.length === 0) {
      setNotice({ type: "err", text: "BOM cần ít nhất một dòng nguyên vật liệu." });
      return;
    }
    if (
      completedLines.some(
        (line) =>
          !materialProducts.some((item) => item.id === line.materialItemId)
      )
    ) {
      setNotice({
        type: "err",
        text: "Hãy chọn một NVL đang hoạt động từ danh sách gợi ý cho tất cả dòng đã nhập.",
      });
      return;
    }
    if (
      completedLines.some((line) => {
        const quantity = Number(line.qtyRequired);
        const scrap = Number(line.scrapRate);
        return (
          !Number.isFinite(quantity) ||
          quantity <= 0 ||
          !Number.isFinite(scrap) ||
          scrap < 0 ||
          scrap > 100
        );
      })
    ) {
      setNotice({
        type: "err",
        text: "Định mức phải lớn hơn 0; tỷ lệ hao hụt phải từ 0 đến 100%.",
      });
      return;
    }
    if (
      editingId &&
      completedLines.some(
        (line) => !line.id && !canCreate
      )
    ) {
      setNotice({
        type: "err",
        text: "Bạn cần quyền inventory.create để thêm dòng định mức.",
      });
      return;
    }
    if (
      editingId &&
      (bomLines[editingId] ?? []).some(
        (line) => !completedLines.some((current) => current.id === line.id)
      ) &&
      !canDelete
    ) {
      setNotice({
        type: "err",
        text: "Bạn cần quyền inventory.delete để xóa dòng định mức.",
      });
      return;
    }

    setSaving(true);

    try {
      const supabase = createSupabaseBrowserClient();
      if (editingId) {
        const { data: updatedBom, error } = await supabase
          .from("boms")
          .update({
            code: normalizedCode,
            name: note.trim() || normalizedCode,
            finished_item_id: finishedItemId,
            version: version.trim(),
            output_qty: output,
            is_active: false,
          })
          .eq("id", editingId)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!updatedBom) {
          throw new Error("Không tìm thấy BOM để cập nhật hoặc bạn không có quyền sửa.");
        }

        const existingLines = bomLines[editingId] ?? [];
        let nextLineNo =
          existingLines.reduce(
            (maximum, line) => Math.max(maximum, line.line_no),
            0
          ) + 1;
        const linePayload = completedLines.map((line) => ({
          line_no: line.lineNo ?? nextLineNo++,
          material_item_id: line.materialItemId,
          qty_required: Number(line.qtyRequired),
          scrap_rate: Number(line.scrapRate),
          note: line.note.trim() || null,
        }));
        for (const [index, line] of completedLines.entries()) {
          if (!line.id) continue;
          const { data: updatedLine, error: lineError } = await supabase
            .from("bom_lines")
            .update({ ...linePayload[index], bom_id: editingId })
            .eq("id", line.id)
            .select("id")
            .maybeSingle();
          if (lineError) throw lineError;
          if (!updatedLine) {
            throw new Error(
              `Không tìm thấy dòng định mức ${line.lineNo ?? index + 1} để cập nhật.`
            );
          }
        }

        const newLinePayload = completedLines
          .map((line, index) => ({ line, payload: linePayload[index] }))
          .filter(({ line }) => !line.id)
          .map(({ payload }) => ({ ...payload, bom_id: editingId }));
        if (newLinePayload.length) {
          const { error: lineError } = await supabase
            .from("bom_lines")
            .insert(newLinePayload);
          if (lineError) throw lineError;
        }

        const removedIds = existingLines
          .filter(
            (existing) =>
              !completedLines.some((current) => current.id === existing.id)
          )
          .map((line) => line.id);
        if (removedIds.length) {
          const { data: deletedLines, error: lineError } = await supabase
            .from("bom_lines")
            .delete()
            .in("id", removedIds)
            .select("id");
          if (lineError) throw lineError;
          if ((deletedLines ?? []).length !== removedIds.length) {
            throw new Error("Không xóa được đầy đủ các dòng định mức đã chọn.");
          }
        }
      } else {
        const linePayload = completedLines.map((line, index) => ({
          line_no: index + 1,
          material_item_id: line.materialItemId,
          qty_required: Number(line.qtyRequired),
          scrap_rate: Number(line.scrapRate),
          note: line.note.trim() || null,
        }));
        const { data, error } = await supabase
          .from("boms")
          .insert({
            code: normalizedCode,
            name: note.trim() || normalizedCode,
            finished_item_id: finishedItemId,
            version: version.trim(),
            output_qty: output,
            is_active: false,
            is_default: false,
          })
          .select("id")
          .single();
        if (error) throw error;
        const { error: lineError } = await supabase
          .from("bom_lines")
          .insert(
            linePayload.map((line) => ({ ...line, bom_id: data.id }))
          );
        if (lineError) {
          const { data: deletedBom, error: cleanupError } = await supabase
            .from("boms")
            .delete()
            .eq("id", data.id)
            .select("id")
            .maybeSingle();
          if (cleanupError || !deletedBom) {
            throw new Error(
              `${lineError.message} Không thể xác nhận việc hoàn tác BOM mới${
                cleanupError ? `: ${cleanupError.message}` : "."
              }`
            );
          }
          throw lineError;
        }
      }

      setNotice({
        type: "ok",
        text: `Đã ${editingId ? "cập nhật" : "tạo"} BOM ${normalizedCode}. BOM ở trạng thái chưa kích hoạt; cần Duyệt để đưa vào sử dụng.`,
      });
      resetForm();
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text:
          error instanceof Error ? error.message : "Không thể lưu định mức BOM.",
      });
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const deleteBom = async (bom: BomListRow) => {
    if (!configured || !canDelete) return;
    if (!window.confirm(`Xóa BOM ${bom.code} và toàn bộ dòng định mức?`)) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("boms")
        .delete()
        .eq("id", bom.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error("Không tìm thấy BOM để xóa hoặc bạn không có quyền xóa.");
      }
      setNotice({ type: "ok", text: `Đã xóa BOM ${bom.code}.` });
      if (editingId === bom.id) resetForm();
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text: error instanceof Error ? error.message : "Không thể xóa BOM.",
      });
    }
  };

  const activateBom = async (bom: BomListRow) => {
    if (!configured || !canApprove) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("boms")
        .update({ is_active: true })
        .eq("id", bom.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error("Không tìm thấy BOM để kích hoạt hoặc bạn không có quyền duyệt.");
      }
      setNotice({
        type: "ok",
        text: `Đã duyệt và kích hoạt BOM ${bom.code}.`,
      });
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text: error instanceof Error ? error.message : "Không thể duyệt BOM.",
      });
    }
  };

  const columns: ColumnDef<BomListRow, unknown>[] = [
    { accessorKey: "code", header: "Mã BOM" },
    { accessorKey: "finished_item_code", header: "Mã thành phẩm" },
    { accessorKey: "finished_item_name", header: "Tên thành phẩm" },
    { accessorKey: "version", header: "Phiên bản" },
    {
      accessorKey: "output_qty",
      header: "SL đầu ra",
      cell: ({ getValue }) => (
        <span className="tabular-nums">{Number(getValue()).toLocaleString("vi-VN")}</span>
      ),
    },
    { accessorKey: "name", header: "Ghi chú" },
    {
      accessorKey: "line_count",
      header: "Số dòng NVL",
      cell: ({ getValue }) => (
        <span className="tabular-nums">{Number(getValue())}</span>
      ),
    },
    {
      accessorKey: "is_active",
      header: "Trạng thái",
      cell: ({ row }) => (
        <StatusBadge status={row.original.is_active ? "ACTIVE" : "INACTIVE"} />
      ),
    },
    {
      id: "actions",
      header: "Thao tác",
      enableGlobalFilter: false,
      cell: ({ row }) => {
        const bom = row.original;
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => openEditForm(bom)}
              title={canEdit ? "Sửa BOM" : "Cần quyền inventory.edit"}
              className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 px-1.5 text-[11px] hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Pencil className="h-3 w-3" />
              Sửa
            </button>
            <button
              type="button"
              disabled={bom.is_active || !canApprove}
              onClick={() => void activateBom(bom)}
              title={
                bom.is_active
                  ? "BOM đã được kích hoạt"
                  : canApprove
                    ? "Duyệt và kích hoạt BOM"
                    : "Cần quyền inventory.approve và inventory.edit"
              }
              className="inline-flex h-6 items-center gap-1 rounded border border-emerald-300 px-1.5 text-[11px] text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCircle2 className="h-3 w-3" />
              Duyệt
            </button>
            <button
              type="button"
              disabled={!canDelete}
              onClick={() => void deleteBom(bom)}
              title={canDelete ? "Xóa BOM" : "Cần quyền inventory.delete"}
              className="inline-flex h-6 items-center gap-1 rounded border border-rose-200 px-1.5 text-[11px] text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
              Xóa
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {formOpen && (
        <form
          onSubmit={saveBom}
          className="shrink-0 rounded border border-slate-300 bg-white shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
            <div>
              <h2 className="text-sm font-bold text-[#1e3a5f]">
                {editingId ? "Sửa định mức BOM" : "Tạo định mức BOM"}
              </h2>
              <p className="text-[11px] text-slate-500">
                BOM mới và BOM vừa sửa cần được duyệt/kích hoạt trước khi sử dụng.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={addLine}
                disabled={!canCreate || saving}
                title={canCreate ? "Thêm dòng NVL" : "Cần quyền inventory.create"}
                className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm dòng
              </button>
              <button
                type="submit"
                disabled={!canChangeForm || saving}
                title={
                  canChangeForm
                    ? "Lưu BOM"
                    : `Cần quyền inventory.${editingId ? "edit" : "create"}`
                }
                className="flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Đang lưu..." : "Lưu BOM"}
              </button>
              <button
                type="button"
                onClick={resetForm}
                disabled={saving}
                className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" />
                Đóng
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 p-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
              Mã BOM *
              <input
                required
                disabled={!canChangeForm}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="VD: BOM-TP-001"
                className={`${inputClass(!canChangeForm)} font-mono uppercase`}
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
              Thành phẩm *
              <select
                required
                disabled={!canChangeForm}
                value={finishedItemId}
                onChange={(event) => setFinishedItemId(event.target.value)}
                className={inputClass(!canChangeForm)}
              >
                <option value="">-- Chọn thành phẩm --</option>
                {finishedProducts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} — {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
              Phiên bản *
              <input
                required
                disabled={!canChangeForm}
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                className={inputClass(!canChangeForm)}
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
              SL thành phẩm đầu ra *
              <input
                required
                type="number"
                min="0.0001"
                step="0.0001"
                disabled={!canChangeForm}
                value={outputQty}
                onChange={(event) => setOutputQty(event.target.value)}
                className={`${inputClass(!canChangeForm)} text-right tabular-nums`}
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
              Ghi chú
              <input
                disabled={!canChangeForm}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Mô tả / ghi chú BOM"
                className={inputClass(!canChangeForm)}
              />
            </label>
          </div>

          <div className="max-h-[42vh] min-h-28 min-w-0 overflow-auto border-t border-slate-200">
            <table className="w-full min-w-[760px] border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-[#eaf0f7] text-[#1e3a5f]">
                <tr>
                  <th className="w-9 border-r border-b border-slate-300 px-1.5 py-1.5">#</th>
                  <th className="min-w-48 border-r border-b border-slate-300 px-2 py-1.5 text-left">
                    Mã NVL (autocomplete)
                  </th>
                  <th className="min-w-48 border-r border-b border-slate-300 px-2 py-1.5 text-left">
                    Tên nguyên vật liệu
                  </th>
                  <th className="w-20 border-r border-b border-slate-300 px-2 py-1.5 text-center">
                    ĐVT
                  </th>
                  <th className="w-32 border-r border-b border-slate-300 px-2 py-1.5 text-right">
                    Định mức tiêu hao
                  </th>
                  <th className="w-28 border-r border-b border-slate-300 px-2 py-1.5 text-right">
                    Hao hụt %
                  </th>
                  <th className="min-w-40 border-r border-b border-slate-300 px-2 py-1.5 text-left">
                    Ghi chú dòng
                  </th>
                  <th className="w-12 border-b border-slate-300 px-1 py-1.5 text-center">
                    Xóa
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, rowIndex) => {
                  const query = line.materialCode.trim().toLowerCase();
                  const suggestions =
                    activeSuggestRow === rowIndex
                      ? materialProducts
                          .filter(
                            (item) =>
                              !query ||
                              item.code.toLowerCase().includes(query) ||
                              item.name.toLowerCase().includes(query)
                          )
                          .slice(0, 12)
                      : [];
                  const selectedMaterial = products.find(
                    (item) => item.id === line.materialItemId
                  );
                  const rowDisabled = editingId
                    ? !canEdit && Boolean(line.id)
                    : !canCreate;

                  return (
                    <tr
                      key={line.key}
                      className="border-b border-slate-200 hover:bg-blue-50/40"
                    >
                      <td className="border-r border-slate-200 px-1.5 py-1 text-center text-[11px] text-slate-400">
                        {rowIndex + 1}
                      </td>
                      <td className="relative border-r border-slate-200 p-0">
                        <input
                          ref={registerCell(rowIndex, "materialCode")}
                          disabled={rowDisabled}
                          value={line.materialCode}
                          placeholder="Nhập mã hoặc tên NVL"
                          onFocus={() => setActiveSuggestRow(rowIndex)}
                          onBlur={() =>
                            window.setTimeout(() => setActiveSuggestRow(null), 120)
                          }
                          onChange={(event) => {
                            updateLine(rowIndex, {
                              materialCode: event.target.value,
                              materialItemId: "",
                              unit: "",
                            });
                            setActiveSuggestRow(rowIndex);
                          }}
                          onKeyDown={(event) =>
                            onLineKeyDown(event, rowIndex, "materialCode")
                          }
                          className="h-7 w-full bg-transparent px-2 font-mono text-xs focus:bg-yellow-50 focus:outline-none disabled:text-slate-500"
                        />
                        {suggestions.length > 0 && !rowDisabled && (
                          <div className="absolute top-7 left-0 z-30 max-h-52 w-80 overflow-y-auto rounded border border-slate-300 bg-white shadow-lg">
                            {suggestions.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onMouseDown={(event) => {
                                  event.preventDefault();
                                  chooseMaterial(rowIndex, item);
                                }}
                                className="flex w-full items-center justify-between border-b border-slate-100 px-2 py-1.5 text-left text-xs hover:bg-blue-50"
                              >
                                <span className="truncate">
                                  <strong className="font-mono text-blue-700">
                                    {item.code}
                                  </strong>{" "}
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
                        {selectedMaterial?.name ?? (
                          <span className="text-slate-300">Chọn mã NVL</span>
                        )}
                      </td>
                      <td className="border-r border-slate-200 bg-slate-50/70 px-2 py-1 text-center text-slate-600">
                        {line.unit}
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          ref={registerCell(rowIndex, "qtyRequired")}
                          type="number"
                          min="0.0001"
                          step="0.0001"
                          disabled={rowDisabled}
                          value={line.qtyRequired}
                          onChange={(event) =>
                            updateLine(rowIndex, {
                              qtyRequired: event.target.value,
                            })
                          }
                          onKeyDown={(event) =>
                            onLineKeyDown(event, rowIndex, "qtyRequired")
                          }
                          className="h-7 w-full bg-transparent px-2 text-right tabular-nums focus:bg-yellow-50 focus:outline-none disabled:text-slate-500"
                        />
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          ref={registerCell(rowIndex, "scrapRate")}
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          disabled={rowDisabled}
                          value={line.scrapRate}
                          onChange={(event) =>
                            updateLine(rowIndex, { scrapRate: event.target.value })
                          }
                          onKeyDown={(event) =>
                            onLineKeyDown(event, rowIndex, "scrapRate")
                          }
                          className="h-7 w-full bg-transparent px-2 text-right tabular-nums focus:bg-yellow-50 focus:outline-none disabled:text-slate-500"
                        />
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          ref={registerCell(rowIndex, "note")}
                          disabled={rowDisabled}
                          value={line.note}
                          onChange={(event) =>
                            updateLine(rowIndex, { note: event.target.value })
                          }
                          onKeyDown={(event) =>
                            onLineKeyDown(event, rowIndex, "note")
                          }
                          placeholder="..."
                          className="h-7 w-full bg-transparent px-2 text-xs focus:bg-yellow-50 focus:outline-none disabled:text-slate-500"
                        />
                      </td>
                      <td className="px-1 py-1 text-center">
                        <button
                          type="button"
                          disabled={Boolean(line.id) && !canDelete}
                          onClick={() => removeLine(rowIndex)}
                          title={
                            line.id && !canDelete
                              ? "Cần quyền inventory.delete"
                              : "Xóa dòng"
                          }
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30"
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
          <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
            Nhấn Tab để chuyển ô; Enter để sang ô tiếp theo, Enter tại ô cuối
            thêm dòng mới. Đơn vị tính tự lấy từ danh mục hàng hóa.
          </div>
        </form>
      )}

      {notice && (
        <div
          className={`shrink-0 rounded border px-2.5 py-1.5 text-xs ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
          role="status"
        >
          {notice.text}
        </div>
      )}

      <div className="min-h-0 flex-1">
        <ErpDataTable
          title="3.4 Định mức nguyên vật liệu (BOM)"
          subtitle="Dữ liệu live từ boms và bom_lines; thành phẩm/NVL lấy từ items."
          data={filteredBoms}
          columns={columns}
          exportFileName="dinh-muc-nguyen-vat-lieu"
          canExport={canExport}
          toolbarExtra={
            <>
              <select
                aria-label="Lọc BOM theo thành phẩm"
                value={productFilter}
                onChange={(event) => setProductFilter(event.target.value)}
                className="h-7 max-w-56 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Tất cả thành phẩm</option>
                {products
                  .filter((item) => item.item_type === "FINISHED")
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {item.name}
                    </option>
                  ))}
              </select>
              <select
                aria-label="Lọc BOM theo trạng thái"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="ALL">Mọi trạng thái</option>
                <option value="ACTIVE">Đang áp dụng</option>
                <option value="INACTIVE">Chưa kích hoạt</option>
              </select>
              <button
                type="button"
                disabled={!canCreate}
                onClick={openNewForm}
                title={canCreate ? "Tạo BOM mới" : "Cần quyền inventory.create"}
                className="flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm BOM
              </button>
              <button
                type="button"
                onClick={() => void loadData()}
                className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs hover:bg-slate-100"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                />
                Tải lại
              </button>
            </>
          }
        />
      </div>
    </div>
  );
}
