export type DocStatus = "DRAFT" | "APPROVED" | "CANCELLED";

export type ModuleId =
  | "system"
  | "master"
  | "inventory"
  | "trade"
  | "accounting"
  | "groupware";

export type TabKey =
  | "dashboard"
  | "sys-branches"
  | "sys-rbac"
  | "sys-audit"
  | "md-items"
  | "md-warehouses"
  | "md-partners"
  | "md-coa"
  | "md-banks"
  | "inv-slip-new"
  | "inv-slips"
  | "inv-balance"
  | "inv-bom"
  | "inv-prod"
  | "trade-quote"
  | "trade-orders"
  | "trade-invoices"
  | "trade-links"
  | "acc-journal-new"
  | "acc-journals"
  | "acc-debts"
  | "acc-assets"
  | "acc-reports"
  | "gw-approvals"
  | "gw-board"
  | "gw-calendar";

export interface NavItem {
  key: TabKey;
  label: string;
  shortLabel?: string;
}

export interface NavGroup {
  id: ModuleId;
  label: string;
  code: string;
  items: NavItem[];
}

export interface OpenTab {
  key: TabKey;
  title: string;
  closable: boolean;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string;
  taxCode: string;
  isActive: boolean;
}

export interface Item {
  id: string;
  code: string;
  name: string;
  spec: string;
  itemType: "GOODS" | "RAW_MATERIAL" | "SEMI_FINISHED" | "FINISHED" | "SERVICE";
  unit: string;
  purchasePrice: number;
  salePrice: number;
  vatRate: number;
  safetyStock: number;
  isActive: boolean;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  branchCode: string;
  whType: "STANDARD" | "FACTORY" | "OUTSOURCE" | "DEFECTIVE";
  isActive: boolean;
}

export interface Partner {
  id: string;
  code: string;
  name: string;
  partnerType: "CUSTOMER" | "SUPPLIER" | "BOTH";
  taxCode: string;
  phone: string;
  contactPerson: string;
  paymentTermDays: number;
  creditLimit: number;
}

export interface Account {
  code: string;
  name: string;
  group: "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE";
  normalSide: "DEBIT" | "CREDIT";
  trackPartner: boolean;
}

export interface BankAccount {
  code: string;
  name: string;
  accountType: "CASH" | "BANK";
  bankName: string;
  accountNumber: string;
  glAccountCode: string;
  currency: string;
}

export interface StockBalanceRow {
  warehouseCode: string;
  warehouseName: string;
  itemCode: string;
  itemName: string;
  unit: string;
  qtyOnHand: number;
  avgUnitCost: number;
  stockValue: number;
  lastTxnDate: string;
}

export interface InventoryDocRow {
  id: string;
  docNo: string;
  docDate: string;
  docType: "IN" | "OUT" | "TRANSFER" | "ADJUST" | "PROD_ISSUE" | "PROD_RECEIPT";
  warehouseCode: string;
  toWarehouseCode?: string;
  totalQty: number;
  totalAmount: number;
  status: DocStatus;
  note: string;
}

export interface CommercialDocRow {
  id: string;
  docNo: string;
  docDate: string;
  flow: "SALES" | "PURCHASE";
  docType:
    | "QUOTATION"
    | "SO"
    | "PO"
    | "DELIVERY"
    | "RECEIPT"
    | "SALES_INVOICE"
    | "PURCHASE_INVOICE"
    | "SALES_RETURN"
    | "PURCHASE_RETURN";
  partnerCode: string;
  partnerName: string;
  totalAmount: number;
  status: DocStatus;
  linkedFrom?: string;
}

export interface DocumentLinkRow {
  id: string;
  sourceDocType: string;
  sourceDocNo: string;
  targetDocType: string;
  targetDocNo: string;
  linkType: string;
  createdAt: string;
}

export interface JournalEntryRow {
  id: string;
  entryNo: string;
  entryDate: string;
  entryType: string;
  description: string;
  totalDebit: number;
  totalCredit: number;
  status: DocStatus;
}

export interface PartnerBalanceRow {
  partnerCode: string;
  partnerName: string;
  accountCode: string;
  totalDebit: number;
  totalCredit: number;
  netBalance: number;
}

export interface AuditLogRow {
  id: number;
  createdAt: string;
  actor: string;
  action: string;
  entityType: string;
  entityCode: string;
  detail: string;
}

export interface EntryGridLine {
  id: string;
  itemCode: string;
  itemName: string;
  unit: string;
  qty: number;
  unitPrice: number;
  vatRate: number;
  note: string;
}
