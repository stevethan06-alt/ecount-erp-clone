"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowRightLeft,
  CheckCircle2,
  Eye,
  FilePlus2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { ErpDataTable } from "@/components/data-grid/ErpDataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatCurrency } from "@/lib/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type CommercialDocument =
  Database["public"]["Tables"]["commercial_documents"]["Row"];
type CommercialLine =
  Database["public"]["Tables"]["commercial_document_lines"]["Row"];
type Partner = Database["public"]["Tables"]["partners"]["Row"];
type Item = Database["public"]["Tables"]["items"]["Row"];
type Warehouse = Database["public"]["Tables"]["warehouses"]["Row"];
type DocumentLink = Database["public"]["Tables"]["document_links"]["Row"];

type ViewMode = "entry" | "orders" | "fulfillment";
type Flow = "SALES" | "PURCHASE";

interface CommercialListRow extends CommercialDocument {
  partner_code: string;
  partner_name: string;
  warehouse_code: string;
  line_count: number;
  linked_from: string;
}

interface DraftLine {
  key: string;
  itemId: string;
  description: string;
  itemCode: string;
  itemName: string;
  unit: string;
  qty: string;
  unitPrice: string;
  discountRate: string;
  vatRate: string;
}

const documentTypes = [
  { value: "QUOTATION", label: "Báo giá" },
  { value: "PO", label: "Đơn mua hàng (PO)" },
  { value: "SO", label: "Đơn bán hàng (SO)" },
  { value: "DELIVERY", label: "Phiếu giao hàng" },
  { value: "RECEIPT", label: "Phiếu nhận hàng" },
  { value: "SALES_INVOICE", label: "Hóa đơn bán hàng" },
  { value: "PURCHASE_INVOICE", label: "Hóa đơn mua hàng" },
  { value: "SALES_RETURN", label: "Trả hàng bán" },
  { value: "PURCHASE_RETURN", label: "Trả hàng mua" },
] as const;

const orderTypes = ["QUOTATION", "PO", "SO"];
const fulfillmentTypes = [
  "DELIVERY",
  "RECEIPT",
  "SALES_INVOICE",
  "PURCHASE_INVOICE",
  "SALES_RETURN",
  "PURCHASE_RETURN",
];
const commercialTypes = new Set<string>(
  documentTypes.map((docType) => docType.value)
);

function documentTypeLabel(type: string) {
  return documentTypes.find((docType) => docType.value === type)?.label ?? type;
}

function defaultFlow(type: string, previous: Flow): Flow {
  if (["PO", "RECEIPT", "PURCHASE_INVOICE", "PURCHASE_RETURN"].includes(type)) {
    return "PURCHASE";
  }
  if (["SO", "DELIVERY", "SALES_INVOICE", "SALES_RETURN"].includes(type)) {
    return "SALES";
  }
  return previous;
}

function nextDocumentType(document: CommercialDocument): string | null {
  switch (document.doc_type) {
    case "QUOTATION":
      return document.flow === "SALES" ? "SO" : "PO";
    case "SO":
      return "DELIVERY";
    case "PO":
      return "RECEIPT";
    case "DELIVERY":
      return "SALES_INVOICE";
    case "RECEIPT":
      return "PURCHASE_INVOICE";
    case "SALES_INVOICE":
      return "SALES_RETURN";
    case "PURCHASE_INVOICE":
      return "PURCHASE_RETURN";
    default:
      return null;
  }
}

function localDate() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

function newDocumentNo(type: string) {
  const prefix =
    type === "QUOTATION"
      ? "BG"
      : type === "SALES_INVOICE"
        ? "HD"
        : type === "PURCHASE_INVOICE"
          ? "MH"
          : type === "DELIVERY"
            ? "GH"
            : type === "RECEIPT"
              ? "NH"
              : type === "SALES_RETURN"
                ? "TH"
                : type === "PURCHASE_RETURN"
                  ? "TN"
                  : type;
  return `${prefix}-${localDate().replaceAll("-", "")}-${crypto
    .randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
}

function blankLine(): DraftLine {
  return {
    key: crypto.randomUUID(),
    itemId: "",
    description: "",
    itemCode: "",
    itemName: "",
    unit: "",
    qty: "1",
    unitPrice: "0",
    discountRate: "0",
    vatRate: "10",
  };
}

function inputClass(disabled: boolean) {
  return `h-7 w-full rounded border border-slate-300 px-2 text-xs focus:border-blue-500 focus:outline-none ${
    disabled ? "bg-slate-100 text-slate-500" : "bg-white"
  }`;
}

function errorText(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return fallback;
}

function lineAmounts(line: DraftLine) {
  const gross = Number(line.qty) * Number(line.unitPrice);
  const discount = gross * (Number(line.discountRate) / 100);
  const tax = (gross - discount) * (Number(line.vatRate) / 100);
  return {
    gross: Math.round(gross * 100) / 100,
    discount: Math.round(discount * 100) / 100,
    tax: Math.round(tax * 100) / 100,
    total: Math.round((gross - discount + tax) * 100) / 100,
  };
}

export function CommercialDocumentsView({ mode }: { mode: ViewMode }) {
  const { configured, hasPermission, profile } = useAuth();
  const canCreate = configured && hasPermission("trade.create");
  const canEdit = configured && hasPermission("trade.edit");
  const canDelete = configured && hasPermission("trade.delete");
  const canApprove = configured && hasPermission("trade.approve");
  const canExport = configured && hasPermission("trade.export");

  const [documents, setDocuments] = useState<CommercialListRow[]>([]);
  const [linesByDocument, setLinesByDocument] = useState<
    Record<string, CommercialLine[]>
  >({});
  const [partners, setPartners] = useState<Partner[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [links, setLinks] = useState<DocumentLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [formOpen, setFormOpen] = useState(mode === "entry");
  const [readOnly, setReadOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [docNo, setDocNo] = useState(() => newDocumentNo("QUOTATION"));
  const [flow, setFlow] = useState<Flow>("SALES");
  const [docType, setDocType] = useState("QUOTATION");
  const [docDate, setDocDate] = useState(localDate());
  const [dueDate, setDueDate] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([blankLine()]);

  const [typeFilter, setTypeFilter] = useState("");
  const [partnerFilter, setPartnerFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const loadData = useCallback(async () => {
    if (!configured) {
      setLoading(false);
      setNotice({
        type: "err",
        text: "Supabase chưa được cấu hình; chứng từ thương mại không thể tải hoặc lưu.",
      });
      return;
    }
    if (!profile?.branchId) {
      setLoading(false);
      setNotice({
        type: "err",
        text: "Tài khoản chưa được gán chi nhánh; không thể tải chứng từ thương mại.",
      });
      setDocuments([]);
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      let documentQuery = supabase
        .from("commercial_documents")
        .select("*")
        .order("doc_date", { ascending: false })
        .order("doc_no");
      let linkQuery = supabase
        .from("document_links")
        .select("*")
        .order("created_at", { ascending: false });
      documentQuery = documentQuery.eq("branch_id", profile.branchId);
      linkQuery = linkQuery.eq("branch_id", profile.branchId);

      const [
        documentResult,
        partnerResult,
        itemResult,
        warehouseResult,
        linkResult,
      ] = await Promise.all([
        documentQuery,
        supabase.from("partners").select("*").order("code"),
        supabase.from("items").select("*").order("code"),
        supabase.from("warehouses").select("*").order("code"),
        linkQuery,
      ]);
      if (documentResult.error) throw documentResult.error;
      if (partnerResult.error) throw partnerResult.error;
      if (itemResult.error) throw itemResult.error;
      if (warehouseResult.error) throw warehouseResult.error;
      if (linkResult.error) throw linkResult.error;

      const documentIds = (documentResult.data ?? []).map(
        (document) => document.id
      );
      const lineResult = documentIds.length
        ? await supabase
            .from("commercial_document_lines")
            .select("*")
            .in("document_id", documentIds)
            .order("line_no")
        : { data: [], error: null };
      if (lineResult.error) throw lineResult.error;

      const partnerRows = partnerResult.data ?? [];
      const warehouseRows = warehouseResult.data ?? [];
      const partnersById = new Map(
        partnerRows.map((partner) => [partner.id, partner])
      );
      const warehousesById = new Map(
        warehouseRows.map((warehouse) => [warehouse.id, warehouse])
      );
      const nextLinesByDocument: Record<string, CommercialLine[]> = {};
      (lineResult.data ?? []).forEach((line) => {
        (nextLinesByDocument[line.document_id] ??= []).push(line);
      });
      const linkRows = linkResult.data ?? [];

      setPartners(partnerRows);
      setItems(itemResult.data ?? []);
      setWarehouses(warehouseRows);
      setLinks(linkRows);
      setLinesByDocument(nextLinesByDocument);
      setDocuments(
        (documentResult.data ?? []).map((document) => {
          const partner = partnersById.get(document.partner_id);
          const warehouse = document.warehouse_id
            ? warehousesById.get(document.warehouse_id)
            : undefined;
          const parent = linkRows.find(
            (link) =>
              link.target_doc_id === document.id &&
              link.link_type === "CONVERTED_TO"
          );
          return {
            ...document,
            partner_code: partner?.code ?? "",
            partner_name: partner?.name ?? "",
            warehouse_code: warehouse?.code ?? "",
            line_count: nextLinesByDocument[document.id]?.length ?? 0,
            linked_from: parent?.source_doc_no ?? "",
          };
        })
      );
    } catch (error) {
      setNotice({
        type: "err",
        text: errorText(error, "Không thể tải chứng từ thương mại từ Supabase."),
      });
    } finally {
      setLoading(false);
    }
  }, [configured, profile?.branchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setFormOpen(false);
    setReadOnly(false);
    setEditingId(null);
    setDocNo(newDocumentNo("QUOTATION"));
    setFlow("SALES");
    setDocType("QUOTATION");
    setDocDate(localDate());
    setDueDate("");
    setPartnerId("");
    setWarehouseId("");
    setNote("");
    setLines([blankLine()]);
  };

  const editable = !readOnly && (editingId ? canEdit : canCreate);
  const currentTypeNeedsWarehouse = [
    "DELIVERY",
    "RECEIPT",
    "SALES_RETURN",
    "PURCHASE_RETURN",
  ].includes(docType);

  const availablePartners = useMemo(
    () =>
      partners.filter(
        (partner) =>
          partner.is_active &&
          (partner.partner_type === "BOTH" ||
            (flow === "SALES" && partner.partner_type === "CUSTOMER") ||
            (flow === "PURCHASE" && partner.partner_type === "SUPPLIER"))
      ),
    [flow, partners]
  );
  const availableWarehouses = useMemo(
    () =>
      warehouses.filter(
        (warehouse) =>
          warehouse.is_active &&
          (!profile?.branchId || warehouse.branch_id === profile.branchId)
      ),
    [profile?.branchId, warehouses]
  );

  const openNewForm = () => {
    if (!canCreate) return;
    setReadOnly(false);
    setEditingId(null);
    setDocNo(newDocumentNo("QUOTATION"));
    setFlow("SALES");
    setDocType("QUOTATION");
    setDocDate(localDate());
    setDueDate("");
    setPartnerId("");
    setWarehouseId("");
    setNote("");
    setLines([blankLine()]);
    setFormOpen(true);
    setNotice(null);
  };

  const setDocumentInForm = (
    document: CommercialDocument,
    documentLines: CommercialLine[],
    forceReadOnly: boolean
  ) => {
    setEditingId(document.id);
    setReadOnly(forceReadOnly);
    setDocNo(document.doc_no);
    setFlow(document.flow as Flow);
    setDocType(document.doc_type);
    setDocDate(document.doc_date);
    setDueDate(document.due_date ?? "");
    setPartnerId(document.partner_id);
    setWarehouseId(document.warehouse_id ?? "");
    setNote(document.note ?? "");
    setLines(
      documentLines.length
        ? documentLines.map((line) => {
            const item = items.find((record) => record.id === line.item_id);
            return {
              key: line.id,
              itemId: line.item_id,
              description: line.description ?? "",
              itemCode: item?.code ?? "",
              itemName: item?.name ?? "",
              unit: item?.unit ?? "",
              qty: String(line.qty),
              unitPrice: String(line.unit_price),
              discountRate: String(line.discount_rate),
              vatRate: String(line.vat_rate),
            };
          })
        : [blankLine()]
    );
    setFormOpen(true);
    setNotice(null);
  };

  const openDocument = (document: CommercialListRow) => {
    const canChange = document.status === "DRAFT" && canEdit;
    setDocumentInForm(
      document,
      linesByDocument[document.id] ?? [],
      !canChange
    );
  };

  const openDocumentById = async (id: string) => {
    const supabase = createSupabaseBrowserClient();
    const [documentResult, linesResult] = await Promise.all([
      supabase.from("commercial_documents").select("*").eq("id", id).single(),
      supabase
        .from("commercial_document_lines")
        .select("*")
        .eq("document_id", id)
        .order("line_no"),
    ]);
    if (documentResult.error) throw documentResult.error;
    if (linesResult.error) throw linesResult.error;
    setDocumentInForm(documentResult.data, linesResult.data ?? [], false);
  };

  const updateLine = (index: number, patch: Partial<DraftLine>) => {
    setLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line
      )
    );
  };

  const updateItem = (index: number, itemId: string) => {
    const item = items.find((record) => record.id === itemId);
    if (!item) {
      updateLine(index, {
        itemId: "",
        itemCode: "",
        itemName: "",
        unit: "",
      });
      return;
    }
    updateLine(index, {
      itemId: item.id,
      itemCode: item.code,
      itemName: item.name,
      unit: item.unit,
      unitPrice: String(
        flow === "PURCHASE"
          ? item.standard_purchase_price
          : item.standard_sale_price
      ),
      vatRate: String(item.vat_rate),
      description: item.name,
    });
  };

  const saveDocument = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editable) return;
    setNotice(null);

    const activeLines = lines.filter((line) => line.itemId);
    const selectedPartner = availablePartners.find(
      (partner) => partner.id === partnerId
    );
    const selectedWarehouse = availableWarehouses.find(
      (warehouse) => warehouse.id === warehouseId
    );
    const partialLine = lines.some(
      (line) =>
        !line.itemId &&
        (line.description.trim() ||
          Number(line.qty) !== 1 ||
          Number(line.unitPrice) !== 0 ||
          Number(line.discountRate) !== 0 ||
          Number(line.vatRate) !== 10)
    );
    if (
      !docNo.trim() ||
      docNo.trim().length > 40 ||
      !selectedPartner ||
      !docDate ||
      (currentTypeNeedsWarehouse && !selectedWarehouse) ||
      (warehouseId && !selectedWarehouse) ||
      activeLines.length === 0 ||
      partialLine
    ) {
      setNotice({
        type: "err",
        text: "Vui lòng nhập số chứng từ hợp lệ, chọn đối tác đang hoạt động đúng luồng, ngày, kho hợp lệ nếu cần và hoàn tất ít nhất một dòng hàng.",
      });
      return;
    }
    if (
      activeLines.some(
        (line) =>
          !items.some((item) => item.id === line.itemId && item.is_active)
      )
    ) {
      setNotice({
        type: "err",
        text: "Mỗi dòng phải chọn một mã hàng đang hoạt động từ danh mục.",
      });
      return;
    }
    if (
      activeLines.some((line) => {
        const qty = Number(line.qty);
        const price = Number(line.unitPrice);
        const discount = Number(line.discountRate);
        const vat = Number(line.vatRate);
        return (
          !line.qty.trim() ||
          !line.unitPrice.trim() ||
          !line.discountRate.trim() ||
          !line.vatRate.trim() ||
          !Number.isFinite(qty) ||
          qty <= 0 ||
          qty >= 1e14 ||
          !Number.isFinite(price) ||
          price < 0 ||
          price >= 1e14 ||
          !Number.isFinite(discount) ||
          discount < 0 ||
          discount > 100 ||
          !Number.isFinite(vat) ||
          vat < 0 ||
          vat > 100
        );
      })
    ) {
      setNotice({
        type: "err",
        text: "Số lượng phải lớn hơn 0; đơn giá không âm; thuế và chiết khấu phải từ 0 đến 100%.",
      });
      return;
    }

    const validatedAmounts = activeLines.map(lineAmounts);
    const validatedTotals = validatedAmounts.reduce(
      (result, amount) => ({
        subtotal: result.subtotal + amount.gross,
        discount: result.discount + amount.discount,
        tax: result.tax + amount.tax,
        total: result.total + amount.total,
      }),
      { subtotal: 0, discount: 0, tax: 0, total: 0 }
    );
    const expectedTotal =
      Math.round(
        (validatedTotals.subtotal -
          validatedTotals.discount +
          validatedTotals.tax) *
          100
      ) / 100;
    if (
      validatedAmounts.some(
        (amount) =>
          !Number.isFinite(amount.gross) ||
          !Number.isFinite(amount.discount) ||
          !Number.isFinite(amount.tax) ||
          !Number.isFinite(amount.total) ||
          amount.tax < 0 ||
          amount.total < 0
      ) ||
      Object.values(validatedTotals).some(
        (amount) => !Number.isFinite(amount) || amount < 0 || amount >= 1e16
      ) ||
      Math.abs(validatedTotals.total - expectedTotal) > 0.01
    ) {
      setNotice({
        type: "err",
        text: "Tổng tiền hoặc tiền VAT vượt giới hạn hợp lệ; vui lòng kiểm tra lại số lượng, đơn giá và thuế.",
      });
      return;
    }

    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: savedDocumentId, error } = await supabase.rpc(
        "save_commercial_document",
        {
          p_document_id: editingId,
          p_doc_no: docNo.trim().toUpperCase(),
          p_flow: flow,
          p_doc_type: docType,
          p_doc_date: docDate,
          p_due_date: dueDate || null,
          p_partner_id: selectedPartner.id,
          p_warehouse_id: selectedWarehouse?.id ?? null,
          p_note: note.trim() || null,
          p_lines: activeLines.map((line) => ({
            item_id: line.itemId,
            description: line.description.trim() || null,
            qty: Number(line.qty),
            unit_price: Number(line.unitPrice),
            discount_rate: Number(line.discountRate),
            vat_rate: Number(line.vatRate),
          })),
        }
      );
      if (error) throw error;
      if (!savedDocumentId) {
        throw new Error("RPC lưu chứng từ không trả về mã chứng từ đã ghi.");
      }

      setNotice({
        type: "ok",
        text: `Đã lưu ${documentTypeLabel(docType)} ${docNo.trim().toUpperCase()} ở trạng thái DRAFT.`,
      });
      resetForm();
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text: errorText(error, "Không thể lưu chứng từ thương mại."),
      });
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const approveDocument = async (document: CommercialListRow) => {
    if (!canApprove || document.status !== "DRAFT") return;
    const effect = ["DELIVERY", "RECEIPT", "SALES_RETURN", "PURCHASE_RETURN"].includes(
      document.doc_type
    )
      ? " Thao tác sẽ ghi biến động kho vào stock_ledger."
      : "";
    if (!window.confirm(`Duyệt ${document.doc_no}?${effect}`)) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("approve_commercial_document", {
        p_document_id: document.id,
      });
      if (error) throw error;
      setNotice({
        type: "ok",
        text: `Đã duyệt ${document.doc_no}${effect ? "; sổ kho đã được ghi." : "."}`,
      });
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text: errorText(error, `Không thể duyệt ${document.doc_no}.`),
      });
    }
  };

  const cancelDocument = async (document: CommercialListRow) => {
    if (!canDelete || document.status === "CANCELLED") return;
    const reason = window.prompt(`Lý do hủy ${document.doc_no}:`);
    if (reason === null) return;
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("cancel_commercial_document", {
        p_document_id: document.id,
        p_reason: reason.trim() || "Hủy chứng từ thương mại",
      });
      if (error) throw error;
      setNotice({
        type: "ok",
        text: `Đã hủy ${document.doc_no}; nếu đã ghi kho, bút toán đảo được append vào stock_ledger.`,
      });
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text: errorText(error, `Không thể hủy ${document.doc_no}.`),
      });
    }
  };

  const convertDocument = async (document: CommercialListRow) => {
    const targetType = nextDocumentType(document);
    if (!canCreate || !targetType || document.status !== "APPROVED") return;
    if (
      !window.confirm(
        `Tạo ${documentTypeLabel(targetType)} kế thừa từ ${document.doc_no}?`
      )
    ) {
      return;
    }
    setNotice(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.rpc(
        "create_next_commercial_document",
        { p_source_id: document.id }
      );
      if (error) throw error;
      if (!data) {
        throw new Error("RPC kế thừa chứng từ không trả về mã chứng từ đã tạo.");
      }
      await openDocumentById(data);
      await loadData();
    } catch (error) {
      setNotice({
        type: "err",
        text: errorText(
          error,
          `Không thể tạo chứng từ kế thừa từ ${document.doc_no}.`
        ),
      });
    }
  };

  const allowedTypes = mode === "orders" ? orderTypes : fulfillmentTypes;
  const filteredDocuments = useMemo(
    () =>
      documents.filter(
        (document) =>
          allowedTypes.includes(document.doc_type) &&
          (!typeFilter || document.doc_type === typeFilter) &&
          (!partnerFilter || document.partner_id === partnerFilter) &&
          (statusFilter === "ALL" || document.status === statusFilter)
      ),
    [allowedTypes, documents, partnerFilter, statusFilter, typeFilter]
  );

  const columns: ColumnDef<CommercialListRow, unknown>[] = [
    { accessorKey: "doc_no", header: "Số chứng từ" },
    { accessorKey: "doc_date", header: "Ngày" },
    { accessorKey: "flow", header: "Luồng" },
    {
      accessorKey: "doc_type",
      header: "Loại",
      cell: ({ getValue }) => documentTypeLabel(String(getValue())),
    },
    { accessorKey: "partner_code", header: "Mã đối tác" },
    { accessorKey: "partner_name", header: "Đối tác" },
    { accessorKey: "warehouse_code", header: "Kho" },
    {
      accessorKey: "subtotal_amount",
      header: "Tiền hàng",
      cell: ({ getValue }) => formatCurrency(Number(getValue())),
    },
    {
      accessorKey: "discount_amount",
      header: "Chiết khấu",
      cell: ({ getValue }) => formatCurrency(Number(getValue())),
    },
    {
      accessorKey: "tax_amount",
      header: "Thuế",
      cell: ({ getValue }) => formatCurrency(Number(getValue())),
    },
    {
      accessorKey: "total_amount",
      header: "Tổng cộng",
      cell: ({ getValue }) => (
        <strong className="tabular-nums">
          {formatCurrency(Number(getValue()))}
        </strong>
      ),
    },
    { accessorKey: "line_count", header: "Số dòng" },
    { accessorKey: "linked_from", header: "Kế thừa từ" },
    {
      accessorKey: "status",
      header: "Trạng thái",
      cell: ({ getValue }) => <StatusBadge status={String(getValue())} />,
    },
    {
      id: "actions",
      header: "Thao tác",
      enableGlobalFilter: false,
      enableSorting: false,
      cell: ({ row }) => {
        const document = row.original;
        const nextType = nextDocumentType(document);
        const isDraft = document.status === "DRAFT";
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => openDocument(document)}
              className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 px-1.5 text-[11px] hover:bg-blue-50"
              title={
                isDraft && canEdit
                  ? "Sửa bản nháp"
                  : isDraft
                    ? "Cần quyền trade.edit"
                    : "Xem chứng từ"
              }
            >
              {isDraft && canEdit ? (
                <FilePlus2 className="h-3 w-3" />
              ) : (
                <Eye className="h-3 w-3" />
              )}
              {isDraft && canEdit ? "Sửa" : "Xem"}
            </button>
            <button
              type="button"
              disabled={!isDraft || !canApprove}
              onClick={() => void approveDocument(document)}
              title={
                !isDraft
                  ? "Chỉ DRAFT mới được duyệt"
                  : canApprove
                    ? "Duyệt chứng từ"
                    : "Cần quyền trade.approve"
              }
              className="inline-flex h-6 items-center gap-1 rounded border border-emerald-300 px-1.5 text-[11px] text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCircle2 className="h-3 w-3" />
              Duyệt
            </button>
            <button
              type="button"
              disabled={document.status === "CANCELLED" || !canDelete}
              onClick={() => void cancelDocument(document)}
              title={
                document.status === "CANCELLED"
                  ? "Chứng từ đã hủy"
                  : canDelete
                    ? "Hủy chứng từ"
                    : "Cần quyền trade.delete"
              }
              className="inline-flex h-6 items-center gap-1 rounded border border-rose-200 px-1.5 text-[11px] text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
              Hủy
            </button>
            <button
              type="button"
              disabled={!nextType || document.status !== "APPROVED" || !canCreate}
              onClick={() => void convertDocument(document)}
              title={
                !nextType
                  ? "Không có bước kế thừa tiếp theo"
                  : !canCreate
                    ? "Cần quyền trade.create"
                    : `Tạo ${documentTypeLabel(nextType)}`
              }
              className="inline-flex h-6 items-center gap-1 rounded border border-blue-300 px-1.5 text-[11px] text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowRightLeft className="h-3 w-3" />
              Kế thừa
            </button>
          </div>
        );
      },
    },
  ];

  const totals = lines.reduce(
    (result, line) => {
      if (!line.itemId) return result;
      const amount = lineAmounts(line);
      return {
        qty: result.qty + Number(line.qty),
        subtotal: result.subtotal + amount.gross,
        discount: result.discount + amount.discount,
        tax: result.tax + amount.tax,
        total: result.total + amount.total,
      };
    },
    { qty: 0, subtotal: 0, discount: 0, tax: 0, total: 0 }
  );

  const showForm = mode === "entry" || formOpen;
  const isStockType = currentTypeNeedsWarehouse;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {notice && (
        <div
          role={notice.type === "err" ? "alert" : "status"}
          className={`flex items-start justify-between gap-2 rounded border px-3 py-2 text-xs ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Đóng">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {mode !== "entry" && (
        <>
          <div className="flex flex-wrap items-end gap-2 rounded border border-slate-300 bg-white px-3 py-2">
            <label className="flex min-w-36 flex-col gap-1 text-[11px] font-medium text-slate-600">
              Loại chứng từ
              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
                className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Tất cả loại</option>
                {allowedTypes.map((type) => (
                  <option key={type} value={type}>
                    {documentTypeLabel(type)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-40 flex-col gap-1 text-[11px] font-medium text-slate-600">
              Đối tác
              <select
                value={partnerFilter}
                onChange={(event) => setPartnerFilter(event.target.value)}
                className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Tất cả đối tác</option>
                {partners.map((partner) => (
                  <option key={partner.id} value={partner.id}>
                    {partner.code} — {partner.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-32 flex-col gap-1 text-[11px] font-medium text-slate-600">
              Trạng thái
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="DRAFT">DRAFT</option>
                <option value="APPROVED">APPROVED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </label>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadData()}
              className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 px-2 text-xs hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Làm mới
            </button>
            {mode === "orders" && (
              <button
                type="button"
                disabled={!canCreate}
                onClick={openNewForm}
                title={canCreate ? "Tạo báo giá/đơn hàng" : "Cần quyền trade.create"}
                className="ml-auto inline-flex h-7 items-center gap-1 rounded border border-blue-700 bg-blue-700 px-2.5 text-xs font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm chứng từ
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1">
            {loading ? (
              <div className="flex h-full items-center justify-center rounded border border-slate-300 bg-white text-xs text-slate-500">
                Đang tải chứng từ thương mại...
              </div>
            ) : (
              <ErpDataTable
                title={
                  mode === "orders"
                    ? "4.2 Báo giá & Đơn hàng (PO/SO)"
                    : "4.3 Giao/Nhận, Hóa đơn & Trả hàng"
                }
                subtitle="Chuyển đổi chỉ từ chứng từ APPROVED; chứng từ DRAFT có thể sửa, mọi trạng thái hủy đều được lưu lịch sử."
                data={filteredDocuments}
                columns={columns}
                exportFileName={
                  mode === "orders" ? "bao-gia-don-hang" : "giao-nhan-hoa-don-tra-hang"
                }
                canExport={canExport}
              />
            )}
          </div>
        </>
      )}

      {showForm && (
        <div
          className={
            mode === "entry"
              ? "min-h-0 flex-1 overflow-y-auto"
              : "fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/40 p-3 sm:p-8"
          }
        >
          <form
            onSubmit={(event) => void saveDocument(event)}
            className={`${
              mode === "entry"
                ? "min-h-full min-w-0"
                : "my-auto max-w-6xl shadow-xl"
            } w-full min-w-0 rounded-lg border border-slate-200 bg-white`}
          >
            <div className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2">
              <div>
                <h2 className="text-sm font-bold text-[#1e3a5f]">
                  {readOnly
                    ? `Chi tiết ${documentTypeLabel(docType)}`
                    : editingId
                      ? `Sửa ${documentTypeLabel(docType)}`
                      : "Lập báo giá / đơn hàng"}
                </h2>
                <p className="text-[11px] text-slate-500">
                  DRAFT → APPROVED → CANCELLED · Giao/Nhận và Trả hàng ghi stock_ledger trong cùng giao dịch.
                </p>
                <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide">
                  {(["DRAFT", "APPROVED", "CANCELLED"] as const).map((step, index) => {
                    const formStatus = editingId
                      ? documents.find((document) => document.id === editingId)?.status ?? "DRAFT"
                      : "DRAFT";
                    const currentIndex = formStatus === "DRAFT" ? 0 : formStatus === "APPROVED" ? 1 : 2;
                    return (
                      <React.Fragment key={step}>
                        {index > 0 && <span className={`h-px w-5 ${index <= currentIndex ? "bg-indigo-400" : "bg-slate-200"}`} />}
                        <span className={index === currentIndex ? "text-indigo-700" : index < currentIndex ? "text-slate-500" : "text-slate-300"}>
                          {step}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
              {mode !== "entry" && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded p-1 text-slate-500 hover:bg-slate-200"
                  aria-label="Đóng form"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
                Số chứng từ
                <input
                  required
                  maxLength={40}
                  value={docNo}
                  onChange={(event) => setDocNo(event.target.value)}
                  disabled={!editable}
                  className={inputClass(!editable)}
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
                Loại chứng từ
                <select
                  value={docType}
                  onChange={(event) => {
                    const selected = event.target.value;
                    setDocType(selected);
                    setFlow((current) => defaultFlow(selected, current));
                    setDocNo(newDocumentNo(selected));
                  }}
                  disabled={!editable || Boolean(editingId)}
                  className={inputClass(!editable || Boolean(editingId))}
                >
                  {documentTypes
                    .filter((type) => orderTypes.includes(type.value))
                    .map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                </select>
              </label>
              {docType === "QUOTATION" && (
                <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
                  Luồng
                  <select
                    value={flow}
                    onChange={(event) => {
                      setFlow(event.target.value as Flow);
                      setPartnerId("");
                    }}
                    disabled={!editable || Boolean(editingId)}
                    className={inputClass(!editable || Boolean(editingId))}
                  >
                    <option value="SALES">Bán hàng</option>
                    <option value="PURCHASE">Mua hàng</option>
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
                Đối tác
                <select
                  required
                  value={partnerId}
                  onChange={(event) => setPartnerId(event.target.value)}
                  disabled={!editable}
                  className={inputClass(!editable)}
                >
                  <option value="">Chọn đối tác</option>
                  {availablePartners.map((partner) => (
                    <option key={partner.id} value={partner.id}>
                      {partner.code} — {partner.name}
                    </option>
                  ))}
                  {partnerId &&
                    !availablePartners.some((partner) => partner.id === partnerId) && (
                      <option value={partnerId}>
                        {partners.find((partner) => partner.id === partnerId)?.code} —{" "}
                        {partners.find((partner) => partner.id === partnerId)?.name}
                      </option>
                    )}
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
                Ngày chứng từ
                <input
                  required
                  type="date"
                  value={docDate}
                  onChange={(event) => setDocDate(event.target.value)}
                  disabled={!editable}
                  className={inputClass(!editable)}
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
                Hạn thanh toán
                <input
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                  disabled={!editable}
                  className={inputClass(!editable)}
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600">
                Kho
                <select
                  required={currentTypeNeedsWarehouse}
                  value={warehouseId}
                  onChange={(event) => setWarehouseId(event.target.value)}
                  disabled={!editable}
                  className={inputClass(!editable)}
                >
                  <option value="">
                    {isStockType ? "Chọn kho bắt buộc" : "Không chọn kho"}
                  </option>
                  {availableWarehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.code} — {warehouse.name}
                    </option>
                  ))}
                  {warehouseId &&
                    !availableWarehouses.some(
                      (warehouse) => warehouse.id === warehouseId
                    ) && (
                      <option value={warehouseId}>
                        {warehouses.find((warehouse) => warehouse.id === warehouseId)?.code} —{" "}
                        {warehouses.find((warehouse) => warehouse.id === warehouseId)?.name}
                      </option>
                    )}
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-[11px] font-medium text-slate-600 lg:col-span-4">
                Ghi chú
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  disabled={!editable}
                  className={inputClass(!editable)}
                />
              </label>
            </div>

            <div className="flex items-center justify-between border-y border-slate-200 bg-slate-50 px-3 py-1.5">
              <div>
                <strong className="text-xs text-slate-700">Chi tiết hàng hóa</strong>
                {editingId && links.some((link) => link.target_doc_id === editingId) && (
                  <span className="ml-2 text-[10px] text-blue-700">
                    Chứng từ kế thừa; số lượng/giá vẫn chỉnh được khi DRAFT.
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={!editable}
                onClick={() => setLines((current) => [...current, blankLine()])}
                className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-[11px] hover:bg-slate-100 disabled:opacity-40"
              >
                <Plus className="h-3 w-3" />
                Thêm dòng
              </button>
            </div>

            <div className="max-h-[45vh] min-w-0 overflow-auto">
              <table className="w-full min-w-[900px] border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="w-9 border-b border-slate-300 px-1 py-1.5">#</th>
                    <th className="min-w-52 border-b border-slate-300 px-2 py-1.5 text-left">Mã hàng</th>
                    <th className="min-w-36 border-b border-slate-300 px-2 py-1.5 text-left">Mô tả</th>
                    <th className="w-24 border-b border-slate-300 px-2 py-1.5 text-right">SL</th>
                    <th className="w-32 border-b border-slate-300 px-2 py-1.5 text-right">Đơn giá</th>
                    <th className="w-24 border-b border-slate-300 px-2 py-1.5 text-right">CK %</th>
                    <th className="w-24 border-b border-slate-300 px-2 py-1.5 text-right">Thuế %</th>
                    <th className="w-36 border-b border-slate-300 px-2 py-1.5 text-right">Thành tiền</th>
                    <th className="w-10 border-b border-slate-300 px-1 py-1.5">Xóa</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => {
                    const amount = lineAmounts(line);
                    return (
                      <tr
                        key={line.key}
                        className={`border-b border-slate-200 hover:bg-blue-50/40 ${
                          index % 2 ? "bg-slate-50/50" : ""
                        }`}
                      >
                        <td className="px-1 py-1 text-center text-slate-400">
                          {index + 1}
                        </td>
                        <td className="p-1">
                          <select
                            value={line.itemId}
                            onChange={(event) => updateItem(index, event.target.value)}
                            disabled={!editable}
                            className={inputClass(!editable)}
                          >
                            <option value="">Chọn mã hàng</option>
                            {items
                              .filter((item) => item.is_active)
                              .map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.code} — {item.name}
                                </option>
                              ))}
                            {line.itemId &&
                              !items.some(
                                (item) => item.id === line.itemId && item.is_active
                              ) && (
                                <option value={line.itemId}>
                                  {line.itemCode} — {line.itemName}
                                </option>
                              )}
                          </select>
                        </td>
                        <td className="p-1">
                          <input
                            value={line.description}
                            onChange={(event) =>
                              updateLine(index, { description: event.target.value })
                            }
                            disabled={!editable}
                            className={inputClass(!editable)}
                          />
                          {line.unit && (
                            <span className="ml-1 text-[10px] text-slate-400">
                              {line.unit}
                            </span>
                          )}
                        </td>
                        <td className="p-1">
                          <input
                            type="number"
                            min="0.0001"
                            step="0.0001"
                            value={line.qty}
                            onChange={(event) =>
                              updateLine(index, { qty: event.target.value })
                            }
                            disabled={!editable}
                            className={`${inputClass(!editable)} text-right tabular-nums`}
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="number"
                            min="0"
                            step="0.0001"
                            value={line.unitPrice}
                            onChange={(event) =>
                              updateLine(index, { unitPrice: event.target.value })
                            }
                            disabled={!editable}
                            className={`${inputClass(!editable)} text-right tabular-nums`}
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={line.discountRate}
                            onChange={(event) =>
                              updateLine(index, {
                                discountRate: event.target.value,
                              })
                            }
                            disabled={!editable}
                            className={`${inputClass(!editable)} text-right tabular-nums`}
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={line.vatRate}
                            onChange={(event) =>
                              updateLine(index, { vatRate: event.target.value })
                            }
                            disabled={!editable}
                            className={`${inputClass(!editable)} text-right tabular-nums`}
                          />
                        </td>
                        <td className="px-2 py-1 text-right font-medium tabular-nums">
                          {formatCurrency(amount.total)}
                        </td>
                        <td className="p-1 text-center">
                          <button
                            type="button"
                            disabled={!editable || lines.length === 1}
                            onClick={() =>
                              setLines((current) =>
                                current.filter((_, lineIndex) => lineIndex !== index)
                              )
                            }
                            title="Xóa dòng"
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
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

            <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-4 border-t border-slate-200 bg-white px-3 py-2 text-xs shadow-[0_-2px_8px_rgb(15_23_42/4%)]">
              <span>
                Tổng SL: <strong>{totals.qty.toLocaleString("vi-VN")}</strong>
              </span>
              <span>Tiền hàng: <strong>{formatCurrency(totals.subtotal)}</strong></span>
              <span>Chiết khấu: <strong>{formatCurrency(totals.discount)}</strong></span>
              <span>Thuế: <strong>{formatCurrency(totals.tax)}</strong></span>
              <span className="text-sm font-semibold text-slate-800">
                Tổng cộng: <strong>{formatCurrency(totals.total)} đ</strong>
              </span>
            </div>

            <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-3 py-2">
              {mode !== "entry" && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-3 text-xs hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                  Đóng
                </button>
              )}
              {!readOnly && (
                <button
                  type="submit"
                  disabled={!editable || saving}
                  title={
                    editable
                      ? "Lưu chứng từ DRAFT"
                      : "Cần quyền trade.create hoặc trade.edit"
                  }
                  className="inline-flex h-7 items-center gap-1 rounded border border-blue-700 bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Đang lưu..." : "Lưu nháp"}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface LinkGridRow {
  id: string;
  source: string;
  linkType: string;
  target: string;
  createdAt: string;
  chain: string;
}

function nodeKey(type: string, id: string) {
  return `${type}:${id}`;
}

function nodeLabel(type: string, docNo: string | null) {
  return `${documentTypeLabel(type)} ${docNo ?? ""}`.trim();
}

export function CommercialDocumentLinksView() {
  const { configured, hasPermission, profile } = useAuth();
  const canExport = configured && hasPermission("trade.export");
  const [rows, setRows] = useState<LinkGridRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    if (!configured) {
      setLoading(false);
      setNotice("Supabase chưa được cấu hình; không thể tải document_links.");
      return;
    }
    if (!profile?.branchId) {
      setLoading(false);
      setNotice("Tài khoản chưa được gán chi nhánh; không thể tải document_links.");
      setRows([]);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      let linksQuery = supabase
        .from("document_links")
        .select("*")
        .order("created_at", { ascending: true });
      linksQuery = linksQuery.eq("branch_id", profile.branchId);
      const { data, error } = await linksQuery;
      if (error) throw error;

      const commercialLinks = (data ?? []).filter(
        (link) =>
          commercialTypes.has(link.source_doc_type) &&
          (commercialTypes.has(link.target_doc_type) ||
            link.target_doc_type === "INVENTORY_DOCUMENT")
      );
      const outgoing = new Map<string, DocumentLink[]>();
      const incoming = new Set<string>();
      commercialLinks.forEach((link) => {
        const source = nodeKey(link.source_doc_type, link.source_doc_id);
        const target = nodeKey(link.target_doc_type, link.target_doc_id);
        const children = outgoing.get(source) ?? [];
        children.push(link);
        outgoing.set(source, children);
        incoming.add(target);
      });

      const chainsByLink = new Map<string, string>();
      const trace = (
        currentKey: string,
        labels: string[],
        visited: Set<string>
      ) => {
        const children = outgoing.get(currentKey) ?? [];
        if (children.length === 0) return;
        for (const link of children) {
          const targetKey = nodeKey(link.target_doc_type, link.target_doc_id);
          const sourceLabel = nodeLabel(link.source_doc_type, link.source_doc_no);
          const path =
            labels.length > 0
              ? labels
              : [sourceLabel];
          const nextLabels = [
            ...path,
            nodeLabel(link.target_doc_type, link.target_doc_no),
          ];
          chainsByLink.set(link.id, nextLabels.join(" → "));
          if (!visited.has(targetKey)) {
            trace(targetKey, nextLabels, new Set([...visited, targetKey]));
          }
        }
      };

      const sources = new Set(
        commercialLinks.map((link) =>
          nodeKey(link.source_doc_type, link.source_doc_id)
        )
      );
      sources.forEach((source) => {
        if (!incoming.has(source)) {
          const firstEdge = outgoing.get(source)?.[0];
          if (firstEdge) {
            trace(
              source,
              [nodeLabel(firstEdge.source_doc_type, firstEdge.source_doc_no)],
              new Set([source])
            );
          }
        }
      });

      setRows(
        commercialLinks.map((link) => ({
          id: link.id,
          source: nodeLabel(link.source_doc_type, link.source_doc_no),
          linkType: link.link_type,
          target: nodeLabel(link.target_doc_type, link.target_doc_no),
          createdAt: link.created_at,
          chain:
            chainsByLink.get(link.id) ??
            `${nodeLabel(link.source_doc_type, link.source_doc_no)} → ${nodeLabel(
              link.target_doc_type,
              link.target_doc_no
            )}`,
        }))
      );
      setNotice(null);
    } catch (error) {
      setNotice(
        errorText(error, "Không thể tải chuỗi liên kết chứng từ.")
      );
    } finally {
      setLoading(false);
    }
  }, [configured, profile?.branchId]);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks]);

  const columns: ColumnDef<LinkGridRow, unknown>[] = [
    { accessorKey: "source", header: "Chứng từ cha" },
    { accessorKey: "linkType", header: "Quan hệ" },
    { accessorKey: "target", header: "Chứng từ con" },
    { accessorKey: "chain", header: "Chuỗi liên kết" },
    { accessorKey: "createdAt", header: "Thời điểm" },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {notice && (
        <div
          role="alert"
          className="flex items-center justify-between rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          <span>{notice}</span>
          <button type="button" onClick={() => void loadLinks()} aria-label="Tải lại">
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {loading ? (
          <div className="flex h-full w-full items-center justify-center rounded border border-slate-300 bg-white text-xs text-slate-500">
            Đang tải liên kết chứng từ...
          </div>
        ) : (
          <ErpDataTable
            title="4.4 Truy vết liên kết chứng từ"
            subtitle="Quan hệ cha–con được đọc từ document_links; bước ghi kho có liên kết POSTED_AS tới inventory_documents."
            data={rows}
            columns={columns}
            exportFileName="commercial-document-links"
            canExport={canExport}
            toolbarExtra={
              <button
                type="button"
                onClick={() => void loadLinks()}
                className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs hover:bg-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Làm mới
              </button>
            }
          />
        )}
      </div>
    </div>
  );
}
