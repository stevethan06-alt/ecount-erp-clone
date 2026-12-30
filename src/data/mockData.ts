import type {
  Account,
  AuditLogRow,
  BankAccount,
  Branch,
  CommercialDocRow,
  DocumentLinkRow,
  InventoryDocRow,
  Item,
  JournalEntryRow,
  Partner,
  PartnerBalanceRow,
  StockBalanceRow,
  Warehouse,
} from "@/types/erp";

export const MOCK_BRANCHES: Branch[] = [
  {
    id: "br-1",
    code: "HQ",
    name: "Trụ sở chính TP.HCM",
    address: "123 Nguyễn Huệ, Q.1, TP.HCM",
    taxCode: "0310000001",
    isActive: true,
  },
  {
    id: "br-2",
    code: "HN",
    name: "Chi nhánh Hà Nội",
    address: "45 Trần Duy Hưng, Cầu Giấy, Hà Nội",
    taxCode: "0310000001-001",
    isActive: true,
  },
];

export const MOCK_ITEMS: Item[] = [
  {
    id: "it-1",
    code: "HH-001",
    name: "Bàn làm việc gỗ MDF",
    spec: "120x60x75cm",
    itemType: "FINISHED",
    unit: "Cái",
    purchasePrice: 850000,
    salePrice: 1450000,
    vatRate: 10,
    safetyStock: 15,
    isActive: true,
  },
  {
    id: "it-2",
    code: "HH-002",
    name: "Ghế xoay văn phòng Ergonomic",
    spec: "Lưới đen, chân thép",
    itemType: "GOODS",
    unit: "Cái",
    purchasePrice: 1200000,
    salePrice: 2150000,
    vatRate: 10,
    safetyStock: 10,
    isActive: true,
  },
  {
    id: "it-3",
    code: "NVL-001",
    name: "Ván MDF phủ Melamine 18mm",
    spec: "1220x2440mm",
    itemType: "RAW_MATERIAL",
    unit: "Tấm",
    purchasePrice: 380000,
    salePrice: 0,
    vatRate: 8,
    safetyStock: 40,
    isActive: true,
  },
  {
    id: "it-4",
    code: "NVL-002",
    name: "Khung chân sắt sơn tĩnh điện",
    spec: "Thép hộp 40x40",
    itemType: "RAW_MATERIAL",
    unit: "Bộ",
    purchasePrice: 240000,
    salePrice: 0,
    vatRate: 8,
    safetyStock: 25,
    isActive: true,
  },
  {
    id: "it-5",
    code: "HH-003",
    name: "Tủ hồ sơ sắt 2 cánh",
    spec: "915x450x1830mm",
    itemType: "GOODS",
    unit: "Cái",
    purchasePrice: 1650000,
    salePrice: 2600000,
    vatRate: 10,
    safetyStock: 8,
    isActive: true,
  },
];

export const MOCK_WAREHOUSES: Warehouse[] = [
  { id: "w-1", code: "KHO-TONG", name: "Kho Tổng TP.HCM", branchCode: "HQ", whType: "STANDARD", isActive: true },
  { id: "w-2", code: "KHO-SX", name: "Kho Nguyên Vật Liệu SX", branchCode: "HQ", whType: "FACTORY", isActive: true },
  { id: "w-3", code: "KHO-HN", name: "Kho Chi Nhánh Hà Nội", branchCode: "HN", whType: "STANDARD", isActive: true },
];

export const MOCK_PARTNERS: Partner[] = [
  {
    id: "p-1",
    code: "KH-001",
    name: "Công ty TNHH Công Nghệ Sao Việt",
    partnerType: "CUSTOMER",
    taxCode: "0312345678",
    phone: "0901234567",
    contactPerson: "Nguyễn Minh Anh",
    paymentTermDays: 30,
    creditLimit: 500000000,
  },
  {
    id: "p-2",
    code: "KH-002",
    name: "Công ty CP Thương Mại Bắc Nam",
    partnerType: "CUSTOMER",
    taxCode: "0109876543",
    phone: "0912345678",
    contactPerson: "Trần Quốc Huy",
    paymentTermDays: 15,
    creditLimit: 300000000,
  },
  {
    id: "p-3",
    code: "NCC-001",
    name: "Công ty TNHH Gỗ Công Nghiệp An Cường",
    partnerType: "SUPPLIER",
    taxCode: "0301112223",
    phone: "02838112233",
    contactPerson: "Lê Hoàng Nam",
    paymentTermDays: 45,
    creditLimit: 0,
  },
  {
    id: "p-4",
    code: "NCC-002",
    name: "Xưởng Cơ Khí Thép Thành Đạt",
    partnerType: "SUPPLIER",
    taxCode: "0304445556",
    phone: "0908887766",
    contactPerson: "Phạm Văn Hùng",
    paymentTermDays: 30,
    creditLimit: 0,
  },
];

export const MOCK_ACCOUNTS: Account[] = [
  { code: "111", name: "Tiền mặt", group: "ASSET", normalSide: "DEBIT", trackPartner: false },
  { code: "112", name: "Tiền gửi ngân hàng", group: "ASSET", normalSide: "DEBIT", trackPartner: false },
  { code: "131", name: "Phải thu khách hàng", group: "ASSET", normalSide: "DEBIT", trackPartner: true },
  { code: "133", name: "Thuế GTGT được khấu trừ", group: "ASSET", normalSide: "DEBIT", trackPartner: false },
  { code: "152", name: "Nguyên liệu, vật liệu", group: "ASSET", normalSide: "DEBIT", trackPartner: false },
  { code: "155", name: "Thành phẩm", group: "ASSET", normalSide: "DEBIT", trackPartner: false },
  { code: "156", name: "Hàng hóa", group: "ASSET", normalSide: "DEBIT", trackPartner: false },
  { code: "211", name: "Tài sản cố định hữu hình", group: "ASSET", normalSide: "DEBIT", trackPartner: false },
  { code: "331", name: "Phải trả người bán", group: "LIABILITY", normalSide: "CREDIT", trackPartner: true },
  { code: "3331", name: "Thuế GTGT phải nộp", group: "LIABILITY", normalSide: "CREDIT", trackPartner: false },
  { code: "334", name: "Phải trả người lao động", group: "LIABILITY", normalSide: "CREDIT", trackPartner: false },
  { code: "411", name: "Vốn đầu tư của chủ sở hữu", group: "EQUITY", normalSide: "CREDIT", trackPartner: false },
  { code: "511", name: "Doanh thu bán hàng", group: "REVENUE", normalSide: "CREDIT", trackPartner: false },
  { code: "632", name: "Giá vốn hàng bán", group: "EXPENSE", normalSide: "DEBIT", trackPartner: false },
  { code: "642", name: "Chi phí quản lý doanh nghiệp", group: "EXPENSE", normalSide: "DEBIT", trackPartner: false },
];

export const MOCK_BANKS: BankAccount[] = [
  { code: "TM-HQ", name: "Quỹ tiền mặt trụ sở", accountType: "CASH", bankName: "-", accountNumber: "-", glAccountCode: "111", currency: "VND" },
  { code: "NH-VCB", name: "Vietcombank CN TP.HCM", accountType: "BANK", bankName: "Vietcombank", accountNumber: "0071001234567", glAccountCode: "112", currency: "VND" },
];

export const MOCK_STOCK_BALANCE: StockBalanceRow[] = [
  { warehouseCode: "KHO-TONG", warehouseName: "Kho Tổng TP.HCM", itemCode: "HH-001", itemName: "Bàn làm việc gỗ MDF", unit: "Cái", qtyOnHand: 42, avgUnitCost: 850000, stockValue: 35700000, lastTxnDate: "2026-12-29" },
  { warehouseCode: "KHO-TONG", warehouseName: "Kho Tổng TP.HCM", itemCode: "HH-002", itemName: "Ghế xoay văn phòng Ergonomic", unit: "Cái", qtyOnHand: 28, avgUnitCost: 1200000, stockValue: 33600000, lastTxnDate: "2026-12-28" },
  { warehouseCode: "KHO-SX", warehouseName: "Kho Nguyên Vật Liệu SX", itemCode: "NVL-001", itemName: "Ván MDF phủ Melamine 18mm", unit: "Tấm", qtyOnHand: 115, avgUnitCost: 380000, stockValue: 43700000, lastTxnDate: "2026-12-27" },
  { warehouseCode: "KHO-SX", warehouseName: "Kho Nguyên Vật Liệu SX", itemCode: "NVL-002", itemName: "Khung chân sắt sơn tĩnh điện", unit: "Bộ", qtyOnHand: 64, avgUnitCost: 240000, stockValue: 15360000, lastTxnDate: "2026-12-26" },
  { warehouseCode: "KHO-HN", warehouseName: "Kho Chi Nhánh Hà Nội", itemCode: "HH-003", itemName: "Tủ hồ sơ sắt 2 cánh", unit: "Cái", qtyOnHand: 14, avgUnitCost: 1650000, stockValue: 23100000, lastTxnDate: "2026-12-25" },
];

export const MOCK_INV_DOCS: InventoryDocRow[] = [
  { id: "id-1", docNo: "PN-202612-001", docDate: "2026-12-27", docType: "IN", warehouseCode: "KHO-SX", totalQty: 100, totalAmount: 38000000, status: "APPROVED", note: "Nhập ván MDF từ NCC-001" },
  { id: "id-2", docNo: "PX-202612-004", docDate: "2026-12-28", docType: "OUT", warehouseCode: "KHO-TONG", totalQty: 12, totalAmount: 14400000, status: "APPROVED", note: "Xuất giao SO-202612-002" },
  { id: "id-3", docNo: "CK-202612-002", docDate: "2026-12-29", docType: "TRANSFER", warehouseCode: "KHO-TONG", toWarehouseCode: "KHO-HN", totalQty: 5, totalAmount: 8250000, status: "DRAFT", note: "Điều chuyển tủ hồ sơ ra HN" },
  { id: "id-4", docNo: "PX-202612-001", docDate: "2026-12-20", docType: "OUT", warehouseCode: "KHO-TONG", totalQty: 2, totalAmount: 2400000, status: "CANCELLED", note: "Đã sinh bút toán đảo trong stock_ledger" },
];

export const MOCK_COMM_DOCS: CommercialDocRow[] = [
  { id: "cd-1", docNo: "BG-202612-001", docDate: "2026-12-20", flow: "SALES", docType: "QUOTATION", partnerCode: "KH-001", partnerName: "Công ty TNHH Công Nghệ Sao Việt", totalAmount: 47850000, status: "APPROVED" },
  { id: "cd-2", docNo: "SO-202612-002", docDate: "2026-12-22", flow: "SALES", docType: "SO", partnerCode: "KH-001", partnerName: "Công ty TNHH Công Nghệ Sao Việt", totalAmount: 47850000, status: "APPROVED", linkedFrom: "BG-202612-001" },
  { id: "cd-3", docNo: "HD-202612-002", docDate: "2026-12-28", flow: "SALES", docType: "SALES_INVOICE", partnerCode: "KH-001", partnerName: "Công ty TNHH Công Nghệ Sao Việt", totalAmount: 47850000, status: "APPROVED", linkedFrom: "PX-202612-004" },
  { id: "cd-4", docNo: "PO-202612-005", docDate: "2026-12-25", flow: "PURCHASE", docType: "PO", partnerCode: "NCC-001", partnerName: "Công ty TNHH Gỗ Công Nghiệp An Cường", totalAmount: 41040000, status: "APPROVED" },
  { id: "cd-5", docNo: "BG-202612-006", docDate: "2026-12-30", flow: "SALES", docType: "QUOTATION", partnerCode: "KH-002", partnerName: "Công ty CP Thương Mại Bắc Nam", totalAmount: 28600000, status: "DRAFT" },
];

export const MOCK_DOC_LINKS: DocumentLinkRow[] = [
  { id: "dl-1", sourceDocType: "QUOTATION", sourceDocNo: "BG-202612-001", targetDocType: "SO", targetDocNo: "SO-202612-002", linkType: "CONVERTED_TO", createdAt: "2026-12-22 09:15" },
  { id: "dl-2", sourceDocType: "SO", sourceDocNo: "SO-202612-002", targetDocType: "DELIVERY", targetDocNo: "PX-202612-004", linkType: "FULFILLED_BY", createdAt: "2026-12-28 14:20" },
  { id: "dl-3", sourceDocType: "DELIVERY", sourceDocNo: "PX-202612-004", targetDocType: "SALES_INVOICE", targetDocNo: "HD-202612-002", linkType: "INVOICED_BY", createdAt: "2026-12-28 16:05" },
  { id: "dl-4", sourceDocType: "PO", sourceDocNo: "PO-202612-005", targetDocType: "RECEIPT", targetDocNo: "PN-202612-001", linkType: "FULFILLED_BY", createdAt: "2026-12-27 10:40" },
];

export const MOCK_JOURNALS: JournalEntryRow[] = [
  { id: "je-1", entryNo: "BT-202612-001", entryDate: "2026-12-28", entryType: "SALES", description: "Ghi nhận doanh thu HD-202612-002", totalDebit: 47850000, totalCredit: 47850000, status: "APPROVED" },
  { id: "je-2", entryNo: "BT-202612-002", entryDate: "2026-12-28", entryType: "COGS", description: "Ghi nhận giá vốn PX-202612-004", totalDebit: 14400000, totalCredit: 14400000, status: "APPROVED" },
  { id: "je-3", entryNo: "PC-202612-003", entryDate: "2026-12-29", entryType: "BANK_OUT", description: "Thanh toán tiền ván MDF NCC-001", totalDebit: 20000000, totalCredit: 20000000, status: "DRAFT" },
  { id: "je-4", entryNo: "BT-202612-000", entryDate: "2026-12-15", entryType: "GENERAL", description: "Bút toán nhầm đã hủy & đảo", totalDebit: 5000000, totalCredit: 5000000, status: "CANCELLED" },
];

export const MOCK_PARTNER_BALANCES: PartnerBalanceRow[] = [
  { partnerCode: "KH-001", partnerName: "Công ty TNHH Công Nghệ Sao Việt", accountCode: "131", totalDebit: 47850000, totalCredit: 15000000, netBalance: 32850000 },
  { partnerCode: "KH-002", partnerName: "Công ty CP Thương Mại Bắc Nam", accountCode: "131", totalDebit: 12000000, totalCredit: 12000000, netBalance: 0 },
  { partnerCode: "NCC-001", partnerName: "Công ty TNHH Gỗ Công Nghiệp An Cường", accountCode: "331", totalDebit: 20000000, totalCredit: 41040000, netBalance: -21040000 },
];

export const MOCK_AUDIT_LOGS: AuditLogRow[] = [
  { id: 104, createdAt: "2026-12-30 14:10", actor: "admin@ecount.local", action: "APPROVE", entityType: "journal_entries", entityCode: "BT-202612-001", detail: "Duyệt bút toán cân bằng 47.850.000" },
  { id: 103, createdAt: "2026-12-29 11:32", actor: "thukho@ecount.local", action: "CREATE", entityType: "inventory_documents", entityCode: "CK-202612-002", detail: "Tạo nháp chuyển kho KHO-TONG -> KHO-HN" },
  { id: 102, createdAt: "2026-12-28 16:05", actor: "sales@ecount.local", action: "LINK", entityType: "document_links", entityCode: "PX-202612-004 → HD-202612-002", detail: "Liên kết chứng từ INVOICED_BY" },
  { id: 101, createdAt: "2026-12-20 09:44", actor: "ketoan@ecount.local", action: "CANCEL", entityType: "inventory_documents", entityCode: "PX-202612-001", detail: "Hủy & sinh bút toán đảo trên stock_ledger" },
];

