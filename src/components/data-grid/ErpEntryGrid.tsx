"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Plus, Save, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import {
  WarehouseGroupBadge,
} from "@/components/modules/WarehouseClassification";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type ItemRow = Pick<
  Database["public"]["Tables"]["items"]["Row"],
  | "id"
  | "code"
  | "name"
  | "unit"
  | "standard_purchase_price"
  | "is_active"
>;
type WarehouseRow = Pick<
  Database["public"]["Tables"]["warehouses"]["Row"],
  "id" | "code" | "name" | "branch_id" | "is_active"
>;
type InventoryDocType = "IN" | "OUT" | "TRANSFER" | "ADJUST";
type EditableCol = "itemCode" | "qty" | "unitCost" | "lotNo" | "note";

interface DraftLine {
  id: string;
  itemId: string | null;
  itemCode: string;
  itemName: string;
  unit: string;
  qty: number;
  unitCost: number;
  lotNo: string;
  note: string;
}

interface ErpEntryGridProps {
  title: string;
  docPrefix: string;
  canCreate?: boolean;
  canApprove?: boolean;
  transferPrefill?: {
    sourceCode: string;
    targetCode: string;
    referenceNote: string;
    lines: {
      item_id: string;
      qty: number;
      unit_cost: number;
      lot_no: string | null;
      note: string | null;
    }[];
  } | null;
  onTransferPrefillConsumed?: () => void;
}

interface PendingDraft {
  id: string;
  docNo: string;
  linesSaved: boolean;
}

interface SuggestionPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

const DOC_TYPES: { value: InventoryDocType; label: string }[] = [
  { value: "IN", label: "Nhập kho" },
  { value: "OUT", label: "Xuất kho" },
  { value: "TRANSFER", label: "Chuyển kho" },
  { value: "ADJUST", label: "Điều chỉnh tăng" },
];

const TRANSFER_PRESETS = [
  {
    key: "project-from-finished",
    flow: "Dự án",
    label: "Bước 1: K-TP → K-TC-DA",
    sourceCode: "K-TP",
    targetCode: "K-TC-DA",
  },
  {
    key: "project-from-material",
    flow: "Dự án",
    label: "Bước 1: K-NVL → K-TC-DA",
    sourceCode: "K-NVL",
    targetCode: "K-TC-DA",
  },
  {
    key: "project-receipt",
    flow: "Dự án",
    label: "Bước 2: K-TC-DA → K-DA",
    sourceCode: "K-TC-DA",
    targetCode: "K-DA",
  },
  {
    key: "production-issue",
    flow: "Sản xuất",
    label: "Bước 1: K-NVL → K-TC-SX",
    sourceCode: "K-NVL",
    targetCode: "K-TC-SX",
  },
  {
    key: "production-to-semi",
    flow: "Sản xuất",
    label: "Bước 2: K-TC-SX → K-BTP",
    sourceCode: "K-TC-SX",
    targetCode: "K-BTP",
  },
  {
    key: "production-to-finished",
    flow: "Sản xuất",
    label: "Bước 2: K-TC-SX → K-TP",
    sourceCode: "K-TC-SX",
    targetCode: "K-TP",
  },
] as const;

function localDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function createDocNo(prefix: string) {
  return `${prefix}-${localDate().replaceAll("-", "")}-${Date.now()}`;
}

function blankLine(): DraftLine {
  return {
    id: crypto.randomUUID(),
    itemId: null,
    itemCode: "",
    itemName: "",
    unit: "",
    qty: 1,
    unitCost: 0,
    lotNo: "",
    note: "",
  };
}

function errorText(error: unknown, fallback: string) {
  if (error instanceof Error) return `${fallback}: ${error.message}`;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return `${fallback}: ${error.message}`;
  }
  return fallback;
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value);
}

export function ErpEntryGrid({
  title,
  docPrefix,
  canCreate = true,
  canApprove = true,
  transferPrefill = null,
  onTransferPrefillConsumed,
}: ErpEntryGridProps) {
  const [items, setItems] = useState<ItemRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [docType, setDocType] = useState<InventoryDocType>("IN");
  const [docDate, setDocDate] = useState("");
  const [docNo, setDocNo] = useState("");
  const [docNote, setDocNote] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [targetWarehouseId, setTargetWarehouseId] = useState("");
  const [selectedTransferPreset, setSelectedTransferPreset] = useState<string | null>(
    null
  );
  const [lines, setLines] = useState<DraftLine[]>([
    blankLine(),
    blankLine(),
    blankLine(),
  ]);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const [itemSearchByRowId, setItemSearchByRowId] = useState<Record<string, string>>({});
  const [suggestionPosition, setSuggestionPosition] =
    useState<SuggestionPosition | null>(null);
  const [pendingDraft, setPendingDraft] = useState<PendingDraft | null>(null);
  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const itemInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const { configured, profile, isAdmin } = useAuth();

  useEffect(() => {
    setDocDate(localDate());
    setDocNo(createDocNo(docPrefix));
  }, [docPrefix]);

  const loadReferences = useCallback(async () => {
    if (!configured) {
      setItems([]);
      setWarehouses([]);
      setStatusError(true);
      setStatusMsg("Supabase chưa được cấu hình; không thể tải hàng hóa và kho.");
      setLoading(false);
      return false;
    }
    if (!profile?.branchId && !isAdmin) {
      setItems([]);
      setWarehouses([]);
      setStatusError(true);
      setStatusMsg("Tài khoản chưa được gán chi nhánh nên không thể lập phiếu kho.");
      setLoading(false);
      return false;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const itemQuery = supabase
        .from("items")
        .select("id, code, name, unit, standard_purchase_price, is_active")
        .eq("is_active", true)
        .order("code");
      let warehouseQuery = supabase
        .from("warehouses")
        .select("id, code, name, branch_id, is_active")
        .eq("is_active", true)
        .order("code");
      if (profile?.branchId) {
        warehouseQuery = warehouseQuery.eq("branch_id", profile.branchId);
      }
      const [itemResult, warehouseResult] = await Promise.all([
        itemQuery,
        warehouseQuery,
      ]);
      if (itemResult.error) throw new Error(`Hàng hóa: ${itemResult.error.message}`);
      if (warehouseResult.error) throw new Error(`Kho: ${warehouseResult.error.message}`);
      setItems(itemResult.data ?? []);
      setWarehouses(warehouseResult.data ?? []);
      setStatusMsg(null);
      setStatusError(false);
      return true;
    } catch (error) {
      setItems([]);
      setWarehouses([]);
      setStatusError(true);
      setStatusMsg(errorText(error, "Không tải được dữ liệu tham chiếu cho phiếu kho"));
      return false;
    } finally {
      setLoading(false);
    }
  }, [configured, isAdmin, profile?.branchId]);

  useEffect(() => {
    void loadReferences();
  }, [loadReferences]);

  useEffect(() => {
    if (
      warehouses.length > 0 &&
      !warehouses.some((warehouse) => warehouse.id === warehouseId)
    ) {
      setWarehouseId(warehouses[0].id);
    }
  }, [warehouseId, warehouses]);

  useEffect(() => {
    if (!transferPrefill || loading) return;
    const source = warehouses.find(
      (warehouse) => warehouse.code.toUpperCase() === transferPrefill.sourceCode
    );
    const target = warehouses.find(
      (warehouse) => warehouse.code.toUpperCase() === transferPrefill.targetCode
    );
    if (!source || !target) {
      const missingCodes = [
        !source ? transferPrefill.sourceCode : null,
        !target ? transferPrefill.targetCode : null,
      ].filter((code): code is string => code !== null);
      setStatusError(true);
      setStatusMsg(
        `Không tải được kho ${missingCodes.join(", ")} để lập bước chuyển tiếp. Kiểm tra chi nhánh và danh mục kho.`
      );
      onTransferPrefillConsumed?.();
      return;
    }
    const prefilledLines: DraftLine[] = [];
    for (const transferLine of transferPrefill.lines) {
      const item = items.find((candidate) => candidate.id === transferLine.item_id);
      if (!item) {
        setStatusError(true);
        setStatusMsg(
          "Không tìm thấy hàng hóa của phiếu chuyển gốc trong danh mục đang hoạt động; hãy kiểm tra danh mục trước khi lập bước 2."
        );
        onTransferPrefillConsumed?.();
        return;
      }
      prefilledLines.push({
        ...blankLine(),
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        qty: transferLine.qty,
        unitCost: transferLine.unit_cost,
        lotNo: transferLine.lot_no ?? "",
        note: transferLine.note ?? "",
      });
    }

    setDocType("TRANSFER");
    setWarehouseId(source.id);
    setTargetWarehouseId(target.id);
    setDocNote(`Bước 2 từ phiếu ${transferPrefill.referenceNote}`);
    if (prefilledLines.length > 0) setLines(prefilledLines);
    setSelectedTransferPreset(
      TRANSFER_PRESETS.find(
        (preset) =>
          preset.sourceCode === transferPrefill.sourceCode &&
          preset.targetCode === transferPrefill.targetCode
      )?.key ?? null
    );
    setStatusError(false);
    setStatusMsg(null);
    onTransferPrefillConsumed?.();
  }, [items, loading, onTransferPrefillConsumed, transferPrefill, warehouses]);

  const selectedWarehouse = warehouses.find((warehouse) => warehouse.id === warehouseId);
  const selectedTargetWarehouse = warehouses.find(
    (warehouse) => warehouse.id === targetWarehouseId
  );
  const transferTargets = selectedWarehouse
    ? warehouses.filter(
        (warehouse) =>
          warehouse.branch_id === selectedWarehouse.branch_id &&
          warehouse.id !== selectedWarehouse.id
      )
    : [];

  const activeLine = lines.find((line) => line.id === activeRowId) ?? null;
  const activeQuery = activeLine
    ? (itemSearchByRowId[activeLine.id] ?? activeLine.itemCode).trim().toLowerCase()
    : "";
  const activeSuggestions = activeLine
    ? items.filter(
        (item) =>
          !activeQuery ||
          item.code.toLowerCase().includes(activeQuery) ||
          item.name.toLowerCase().includes(activeQuery)
      )
    : [];

  useEffect(() => {
    if (!activeRowId) {
      setSuggestionPosition(null);
      return;
    }

    const updatePosition = () => {
      const input = itemInputRefs.current[activeRowId];
      if (!input) {
        setSuggestionPosition(null);
        return;
      }

      const rect = input.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setSuggestionPosition(null);
        return;
      }

      const gap = 8;
      const width = Math.min(Math.max(rect.width, 320), window.innerWidth - gap * 2);
      const left = Math.min(
        Math.max(rect.left, gap),
        Math.max(gap, window.innerWidth - width - gap)
      );
      const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - gap);
      const spaceAbove = Math.max(0, rect.top - gap);
      const placeAbove = spaceBelow < 224 && spaceAbove > spaceBelow;
      const maxHeight = Math.min(224, placeAbove ? spaceAbove : spaceBelow);

      setSuggestionPosition({
        top: placeAbove ? rect.top - maxHeight : rect.bottom,
        left,
        width,
        maxHeight,
      });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [activeRowId]);

  const focusCell = (row: number, col: EditableCol) => {
    requestAnimationFrame(() => {
      const target = cellRefs.current[`${row}:${col}`];
      if (target) {
        target.focus();
        target.select();
      }
    });
  };

  const registerRef = (row: number, col: EditableCol) => (element: HTMLInputElement | null) => {
    cellRefs.current[`${row}:${col}`] = element;
  };

  const addLine = () => {
    if (pendingDraft?.linesSaved) return;
    setLines((current) => [...current, blankLine()]);
  };

  const removeLine = (index: number) => {
    if (pendingDraft?.linesSaved) return;
    const removedRowId = lines[index]?.id;
    if (removedRowId) {
      setItemSearchByRowId((current) => {
        const next = { ...current };
        delete next[removedRowId];
        return next;
      });
      setActiveRowId((current) => (current === removedRowId ? null : current));
    }
    setLines((current) => {
      if (current.length === 1) return [blankLine()];
      return current.filter((_, lineIndex) => lineIndex !== index);
    });
  };

  const updateLine = (rowIndex: number, patch: Partial<DraftLine>) => {
    if (pendingDraft?.linesSaved) return;
    setLines((current) =>
      current.map((line, index) => (index === rowIndex ? { ...line, ...patch } : line))
    );
  };

  const applyItem = (rowId: string, item: ItemRow) => {
    const rowIndex = lines.findIndex((line) => line.id === rowId);
    if (rowIndex < 0) return;
    updateLine(rowIndex, {
      itemId: item.id,
      itemCode: item.code,
      itemName: item.name,
      unit: item.unit,
      unitCost: item.standard_purchase_price,
    });
    setItemSearchByRowId((current) => ({ ...current, [rowId]: item.code }));
    setActiveRowId(null);
    focusCell(rowIndex, "qty");
  };

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    col: EditableCol
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const columnOrder: EditableCol[] = ["itemCode", "qty", "unitCost", "lotNo", "note"];
    const columnIndex = columnOrder.indexOf(col);
    if (columnIndex < columnOrder.length - 1) {
      focusCell(rowIndex, columnOrder[columnIndex + 1]);
    } else if (rowIndex < lines.length - 1) {
      focusCell(rowIndex + 1, "itemCode");
    } else {
      addLine();
      window.setTimeout(() => focusCell(rowIndex + 1, "itemCode"), 20);
    }
  };

  const totals = useMemo(
    () =>
      lines.reduce(
        (total, line) => {
          if (!line.itemId) return total;
          return {
            qty: total.qty + line.qty,
            amount: total.amount + line.qty * line.unitCost,
          };
        },
        { qty: 0, amount: 0 }
      ),
    [lines]
  );

  const resetForm = () => {
    setPendingDraft(null);
    setDocType("IN");
    setDocDate(localDate());
    setDocNo(createDocNo(docPrefix));
    setDocNote("");
    setTargetWarehouseId("");
    setSelectedTransferPreset(null);
    setLines([blankLine(), blankLine(), blankLine()]);
    setItemSearchByRowId({});
    setActiveRowId(null);
  };

  const applyTransferPreset = (presetKey: string) => {
    const preset = TRANSFER_PRESETS.find((entry) => entry.key === presetKey);
    if (!preset || pendingDraft) return;
    const source = warehouses.find(
      (warehouse) => warehouse.code.toUpperCase() === preset.sourceCode
    );
    const target = warehouses.find(
      (warehouse) => warehouse.code.toUpperCase() === preset.targetCode
    );
    const missingCodes = [
      !source ? preset.sourceCode : null,
      !target ? preset.targetCode : null,
    ].filter(Boolean);
    if (!source || !target) {
      setStatusError(true);
      setStatusMsg(
        `Thiếu kho ${missingCodes.join(", ")} trong chi nhánh hiện tại. Tải lại danh mục hoặc khởi tạo bộ kho mẫu tại 2.2.`
      );
      return;
    }

    setDocType("TRANSFER");
    setWarehouseId(source.id);
    setTargetWarehouseId(target.id);
    setSelectedTransferPreset(preset.key);
    setStatusMsg(null);
    setStatusError(false);
  };

  const handleSave = async (targetStatus: "DRAFT" | "APPROVED") => {
    if (!canCreate && !pendingDraft) return;
    if (targetStatus === "APPROVED" && !canApprove) return;
    setStatusMsg(null);
    setSaving(true);
    let documentId = pendingDraft?.id ?? null;
    let savedLines = pendingDraft?.linesSaved ?? false;
    let savedDocNo = pendingDraft?.docNo ?? "";
    try {
      const normalizedDocNo = docNo.trim();
      if (!normalizedDocNo) throw new Error("Số chứng từ không được để trống.");
      if (normalizedDocNo.length > 40) throw new Error("Số chứng từ không được vượt quá 40 ký tự.");
      if (!docDate || Number.isNaN(Date.parse(docDate))) {
        throw new Error("Vui lòng chọn ngày chứng từ hợp lệ.");
      }
      const sourceWarehouse = warehouses.find((warehouse) => warehouse.id === warehouseId);
      if (!warehouseId.trim() || !sourceWarehouse) {
        throw new Error("Vui lòng chọn kho hợp lệ.");
      }
      if (
        profile?.branchId &&
        sourceWarehouse.branch_id !== profile.branchId
      ) {
        throw new Error("Kho đã chọn không thuộc chi nhánh được gán cho tài khoản.");
      }
      if (!profile?.branchId && !isAdmin) {
        throw new Error("Tài khoản chưa được gán chi nhánh.");
      }
      let destinationWarehouse: WarehouseRow | null = null;
      if (docType === "TRANSFER") {
        destinationWarehouse =
          warehouses.find((warehouse) => warehouse.id === targetWarehouseId) ?? null;
        if (!targetWarehouseId.trim() || !destinationWarehouse) {
          throw new Error("Vui lòng chọn kho đích hợp lệ.");
        }
        if (destinationWarehouse.id === sourceWarehouse.id) {
          throw new Error("Kho nguồn và kho đích phải khác nhau.");
        }
        if (destinationWarehouse.branch_id !== sourceWarehouse.branch_id) {
          throw new Error("Kho đích phải thuộc cùng chi nhánh với kho nguồn.");
        }
      }

      const enteredLines = lines.filter(
        (line) => line.itemId || line.itemCode.trim() || line.itemName.trim()
      );
      if (enteredLines.length === 0) {
        throw new Error("Vui lòng chọn ít nhất một hàng hóa.");
      }
      const linePayload = enteredLines.map((line, index) => {
        const item = items.find(
          (candidate) => candidate.id === line.itemId && candidate.is_active
        );
        if (!item) {
          throw new Error(`Dòng ${index + 1}: vui lòng chọn hàng hóa hợp lệ từ danh sách.`);
        }
        if (!Number.isFinite(line.qty) || line.qty <= 0) {
          throw new Error(`Dòng ${index + 1}: số lượng phải lớn hơn 0.`);
        }
        if (!Number.isFinite(line.unitCost) || line.unitCost < 0) {
          throw new Error(`Dòng ${index + 1}: đơn giá không được âm.`);
        }
        return {
          line_no: index + 1,
          item_id: item.id,
          qty: line.qty,
          unit_cost: line.unitCost,
          lot_no: line.lotNo.trim() || null,
          note: line.note.trim() || null,
        };
      });

      if (!documentId) {
        const { data, error } = await createSupabaseBrowserClient()
          .from("inventory_documents")
          .insert({
            branch_id: sourceWarehouse.branch_id,
            doc_no: normalizedDocNo,
            doc_type: docType,
            doc_date: docDate,
            warehouse_id: sourceWarehouse.id,
            to_warehouse_id: destinationWarehouse?.id ?? null,
            status: "DRAFT",
            reference_note: docNote.trim() || null,
          })
          .select("id")
          .single();
        if (error) throw error;
        documentId = data.id;
        savedDocNo = normalizedDocNo;
        setPendingDraft({ id: data.id, docNo: normalizedDocNo, linesSaved: false });
      }

      if (!savedLines) {
        const savedDocumentId = documentId;
        if (!savedDocumentId) throw new Error("Thiếu mã phiếu kho sau khi lưu nháp.");
        const { error } = await createSupabaseBrowserClient()
          .from("inventory_document_lines")
          .insert(
            linePayload.map((line) => ({
              ...line,
              document_id: savedDocumentId,
            }))
          );
        if (error) {
          setPendingDraft({ id: documentId, docNo: savedDocNo || normalizedDocNo, linesSaved: false });
          throw new Error(
            `Phiếu nháp ${savedDocNo || normalizedDocNo} đã tạo nhưng chưa lưu được dòng hàng: ${error.message}. Có thể sửa dòng rồi thử lưu lại.`
          );
        }
        savedLines = true;
        setPendingDraft({ id: documentId, docNo: savedDocNo || normalizedDocNo, linesSaved: true });
      }

      if (targetStatus === "APPROVED") {
        const { error } = await createSupabaseBrowserClient().rpc(
          "approve_inventory_document",
          { p_document_id: documentId }
        );
        if (error) throw error;
      }

      const finalDocNo = savedDocNo || normalizedDocNo;
      resetForm();
      setStatusError(false);
      setStatusMsg(
        targetStatus === "APPROVED"
          ? `Đã lưu và duyệt phiếu ${finalDocNo}; stock_ledger được ghi qua RPC.`
          : `Đã lưu nháp ${finalDocNo} vào Supabase.`
      );
    } catch (error) {
      setStatusError(true);
      if (documentId && !savedLines) {
        const failedDocNo = savedDocNo || docNo.trim();
        setPendingDraft({ id: documentId, docNo: failedDocNo, linesSaved: false });
        setStatusMsg(
          errorText(
            error,
            `Phiếu nháp ${failedDocNo} đã tạo nhưng chưa lưu được dòng hàng.`
          )
        );
      } else if (documentId && savedLines && targetStatus === "APPROVED") {
        setStatusMsg(
          errorText(
            error,
            `Phiếu ${savedDocNo || docNo.trim()} đã lưu ở trạng thái DRAFT nhưng chưa duyệt được.`
          )
        );
      } else {
        setStatusMsg(errorText(error, "Không lưu được phiếu kho"));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-xs">
      <div className="sticky top-0 z-20 border-b border-slate-200 bg-white px-3 py-2">
        <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
            <p className="text-[11px] text-slate-500">
              Hàng hóa, kho và phiếu được đọc/ghi trực tiếp trên Supabase.
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={addLine}
              disabled={Boolean(pendingDraft?.linesSaved)}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm dòng
            </button>
            <button
              type="button"
              onClick={() => void handleSave("DRAFT")}
              disabled={saving || (!canCreate && !pendingDraft)}
              title={canCreate ? "Lưu nháp vào Supabase" : "Cần quyền inventory.create"}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {pendingDraft ? "Thử lưu lại" : "Lưu nháp"}
            </button>
            <button
              type="button"
              onClick={() => void handleSave("APPROVED")}
              disabled={saving || (!pendingDraft && !canCreate) || !canApprove}
              title={canApprove ? "Lưu và duyệt qua RPC Supabase" : "Cần quyền inventory.approve"}
              className="inline-flex h-8 items-center gap-1 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Lưu &amp; Duyệt
            </button>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex min-w-0 flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Số chứng từ
            <input
              required
              maxLength={40}
              value={docNo}
              disabled={Boolean(pendingDraft)}
              onChange={(event) => setDocNo(event.target.value)}
              className="h-8 min-w-0 rounded-md border border-slate-200 px-2 font-mono text-xs tabular-nums disabled:bg-slate-100"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Ngày chứng từ
            <input
              required
              type="date"
              value={docDate}
              disabled={Boolean(pendingDraft)}
              onChange={(event) => setDocDate(event.target.value)}
              className="h-8 min-w-0 rounded-md border border-slate-200 px-2 text-xs tabular-nums disabled:bg-slate-100"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Loại phiếu
            <select
              value={docType}
              disabled={Boolean(pendingDraft)}
              onChange={(event) => {
                setDocType(event.target.value as InventoryDocType);
                setTargetWarehouseId("");
                setSelectedTransferPreset(null);
              }}
              className="h-8 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs disabled:bg-slate-100"
            >
              {DOC_TYPES.map((type) => (
                <option key={type.value} value={type.value}>{type.label}</option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-0.5 text-[11px] font-medium text-slate-600">
            Kho thao tác
            <select
              required
              value={warehouseId}
              disabled={Boolean(pendingDraft) || loading}
              onChange={(event) => {
                setWarehouseId(event.target.value);
                setTargetWarehouseId("");
                setSelectedTransferPreset(null);
              }}
              className="h-8 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs disabled:bg-slate-100"
            >
              <option value="">Chọn kho</option>
              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code} — {warehouse.name}
                </option>
              ))}
            </select>
            {selectedWarehouse && (
              <WarehouseGroupBadge code={selectedWarehouse.code} />
            )}
          </label>
          {docType === "TRANSFER" ? (
            <label className="flex min-w-0 flex-col gap-0.5 text-[11px] font-medium text-slate-600">
              Kho đích
              <select
                required
                value={targetWarehouseId}
                disabled={Boolean(pendingDraft)}
                onChange={(event) => {
                  setTargetWarehouseId(event.target.value);
                  setSelectedTransferPreset(null);
                }}
                className="h-8 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs disabled:bg-slate-100"
              >
                <option value="">Chọn kho đích</option>
                {transferTargets.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} — {warehouse.name}
                  </option>
                ))}
              </select>
              {selectedTargetWarehouse && (
                <WarehouseGroupBadge code={selectedTargetWarehouse.code} />
              )}
            </label>
          ) : (
            <label className="flex min-w-0 flex-col gap-0.5 text-[11px] font-medium text-slate-600">
              Diễn giải
              <input
                value={docNote}
                disabled={Boolean(pendingDraft)}
                onChange={(event) => setDocNote(event.target.value)}
                placeholder="Ghi chú chứng từ"
                className="h-8 min-w-0 rounded-md border border-slate-200 px-2 text-xs disabled:bg-slate-100"
              />
            </label>
          )}
          {docType === "TRANSFER" && (
            <label className="flex min-w-0 flex-col gap-0.5 text-[11px] font-medium text-slate-600 sm:col-span-2 lg:col-span-5">
              Diễn giải
              <input
                value={docNote}
                disabled={Boolean(pendingDraft)}
                onChange={(event) => setDocNote(event.target.value)}
                placeholder="Ghi chú chứng từ"
                className="h-8 min-w-0 rounded-md border border-slate-200 px-2 text-xs disabled:bg-slate-100"
              />
            </label>
          )}
        </div>

        {docType === "TRANSFER" && (
          <div className="mt-2 rounded-md border border-cyan-200 bg-cyan-50 p-2.5">
            <p className="text-[11px] font-semibold text-cyan-950">
              Gợi ý chuyển qua kho trung chuyển
            </p>
            <p className="mt-0.5 text-[10px] text-cyan-900">
              Mỗi bước là một phiếu chuyển riêng. Duyệt bước 1 để ghi hàng vào kho trung chuyển; chỉ lập và duyệt bước 2 khi hàng đã đến kho đích.
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(["Dự án", "Sản xuất"] as const).map((flow) => (
                <div key={flow} className="rounded border border-cyan-100 bg-white p-2">
                  <p className="mb-1 text-[10px] font-semibold text-slate-700">
                    Luồng {flow.toLowerCase()}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {TRANSFER_PRESETS.filter((preset) => preset.flow === flow).map(
                      (preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          aria-pressed={selectedTransferPreset === preset.key}
                          disabled={Boolean(pendingDraft) || loading || saving}
                          onClick={() => applyTransferPreset(preset.key)}
                          className={`rounded border px-2 py-1 text-[10px] font-medium disabled:opacity-50 ${
                            selectedTransferPreset === preset.key
                              ? "border-indigo-500 bg-indigo-50 text-indigo-800"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {preset.label}
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
            {selectedTransferPreset && (
              <p
                role="note"
                className="mt-2 rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[10px] text-indigo-900"
              >
                Đã điền tuyến chuyển. Đây vẫn là phiếu nhập tay; kiểm tra số lượng thực nhận, sau đó lưu nháp và duyệt riêng bước này.
              </p>
            )}
          </div>
        )}

        {statusMsg && (
          <div
            role={statusError ? "alert" : "status"}
            className={`mt-2 rounded-md border px-3 py-2 text-xs ${
              statusError
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {statusMsg}
          </div>
        )}
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        <div className="w-full min-w-0 overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600">
              <tr>
                <th className="w-9 border-b border-slate-200 px-1 py-2 text-center">#</th>
                <th className="w-44 border-b border-slate-200 px-2 py-2 text-left">Mã hàng</th>
                <th className="min-w-[180px] border-b border-slate-200 px-2 py-2 text-left">Tên hàng hóa</th>
                <th className="w-16 border-b border-slate-200 px-2 py-2 text-left">ĐVT</th>
                <th className="w-28 border-b border-slate-200 px-2 py-2 text-right">Số lượng</th>
                <th className="w-32 border-b border-slate-200 px-2 py-2 text-right">Đơn giá vốn</th>
                <th className="w-36 border-b border-slate-200 px-2 py-2 text-left">Số lô</th>
                <th className="w-36 border-b border-slate-200 px-2 py-2 text-left">Ghi chú</th>
                <th className="w-24 border-b border-slate-200 px-2 py-2 text-right">Thành tiền</th>
                <th className="w-10 border-b border-slate-200 px-1 py-2 text-center">Xóa</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, rowIndex) => {
                const lineTotal = line.qty * line.unitCost;
                return (
                  <tr key={line.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-1 py-2 text-center text-slate-400">{rowIndex + 1}</td>
                    <td className="p-0">
                      <input
                        ref={(element) => {
                          itemInputRefs.current[line.id] = element;
                          registerRef(rowIndex, "itemCode")(element);
                        }}
                        value={line.itemCode}
                        disabled={Boolean(pendingDraft?.linesSaved)}
                        placeholder="Tìm mã hoặc tên hàng"
                        onFocus={() => {
                          setActiveRowId(line.id);
                          setItemSearchByRowId((current) => ({
                            ...current,
                            [line.id]: line.itemCode,
                          }));
                        }}
                        onBlur={() => {
                          window.setTimeout(() => {
                            setActiveRowId((current) =>
                              current === line.id ? null : current
                            );
                          }, 0);
                        }}
                        onChange={(event) => {
                          const searchTerm = event.target.value;
                          updateLine(rowIndex, {
                            itemId: null,
                            itemCode: searchTerm,
                            itemName: "",
                            unit: "",
                          });
                          setActiveRowId(line.id);
                          setItemSearchByRowId((current) => ({
                            ...current,
                            [line.id]: searchTerm,
                          }));
                        }}
                        onKeyDown={(event) => handleKeyDown(event, rowIndex, "itemCode")}
                        className="h-9 w-full border-b border-slate-100 bg-transparent px-2 font-mono text-xs focus:bg-indigo-50 focus:outline-none disabled:bg-slate-100"
                      />
                    </td>
                    <td className="px-2 py-2 text-slate-700">{line.itemName || "—"}</td>
                    <td className="px-2 py-2 text-slate-600">{line.unit || "—"}</td>
                    <td className="p-0">
                      <input
                        ref={registerRef(rowIndex, "qty")}
                        type="number"
                        min="0.0001"
                        step="0.0001"
                        value={line.qty}
                        disabled={Boolean(pendingDraft?.linesSaved)}
                        onChange={(event) =>
                          updateLine(rowIndex, { qty: Number(event.target.value) })
                        }
                        onKeyDown={(event) => handleKeyDown(event, rowIndex, "qty")}
                        className="h-9 w-full bg-transparent px-2 text-right tabular-nums focus:bg-indigo-50 focus:outline-none disabled:bg-slate-100"
                      />
                    </td>
                    <td className="p-0">
                      <input
                        ref={registerRef(rowIndex, "unitCost")}
                        type="number"
                        min="0"
                        step="0.0001"
                        value={line.unitCost}
                        disabled={Boolean(pendingDraft?.linesSaved)}
                        onChange={(event) =>
                          updateLine(rowIndex, { unitCost: Number(event.target.value) })
                        }
                        onKeyDown={(event) => handleKeyDown(event, rowIndex, "unitCost")}
                        className="h-9 w-full bg-transparent px-2 text-right tabular-nums focus:bg-indigo-50 focus:outline-none disabled:bg-slate-100"
                      />
                    </td>
                    <td className="p-0">
                      <input
                        ref={registerRef(rowIndex, "lotNo")}
                        value={line.lotNo}
                        disabled={Boolean(pendingDraft?.linesSaved)}
                        onChange={(event) => updateLine(rowIndex, { lotNo: event.target.value })}
                        onKeyDown={(event) => handleKeyDown(event, rowIndex, "lotNo")}
                        className="h-9 w-full bg-transparent px-2 font-mono text-xs focus:bg-indigo-50 focus:outline-none disabled:bg-slate-100"
                      />
                    </td>
                    <td className="p-0">
                      <input
                        ref={registerRef(rowIndex, "note")}
                        value={line.note}
                        disabled={Boolean(pendingDraft?.linesSaved)}
                        onChange={(event) => updateLine(rowIndex, { note: event.target.value })}
                        onKeyDown={(event) => handleKeyDown(event, rowIndex, "note")}
                        className="h-9 w-full bg-transparent px-2 text-xs focus:bg-indigo-50 focus:outline-none disabled:bg-slate-100"
                      />
                    </td>
                    <td className="px-2 py-2 text-right font-medium tabular-nums">
                      {formatMoney(lineTotal)}
                    </td>
                    <td className="px-1 py-2 text-center">
                      <button
                        type="button"
                        disabled={Boolean(pendingDraft?.linesSaved)}
                        onClick={() => removeLine(rowIndex)}
                        title="Xóa dòng"
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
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

      {activeRowId && activeLine && suggestionPosition && typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed z-[1000] overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg"
            style={{
              top: suggestionPosition.top,
              left: suggestionPosition.left,
              width: suggestionPosition.width,
              maxHeight: suggestionPosition.maxHeight,
            }}
          >
            {activeSuggestions.length > 0 ? (
              activeSuggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    applyItem(activeLine.id, item);
                  }}
                  className="flex w-full items-center justify-between border-b border-slate-100 px-2.5 py-2 text-left hover:bg-slate-50"
                >
                  <span className="min-w-0 truncate">
                    <strong className="font-mono text-indigo-700">{item.code}</strong>
                    {" — "}{item.name}
                  </span>
                  <span className="ml-2 shrink-0 text-[10px] text-slate-500">
                    {item.unit}
                  </span>
                </button>
              ))
            ) : (
              <p className="px-2.5 py-2 text-slate-500">Không tìm thấy hàng hóa phù hợp.</p>
            )}
          </div>,
          document.body
        )}

      <div className="sticky bottom-0 flex min-w-0 flex-wrap items-center justify-end gap-5 border-t border-slate-200 bg-white px-4 py-2 text-xs">
        <div>Tổng SL: <strong className="tabular-nums">{totals.qty}</strong></div>
        <div>Tiền hàng: <strong className="tabular-nums">{formatMoney(totals.amount)}</strong></div>
        {loading && <span className="text-slate-500">Đang tải danh mục...</span>}
      </div>
    </div>
  );
}
