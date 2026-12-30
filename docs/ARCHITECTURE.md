# Kiến trúc hệ thống - ECOUNT ERP Clone

## 1. Nguyên tắc bất biến
1. **Sổ cái duy nhất (Single Source of Truth):**
   - **Tồn kho:** Không có cột `quantity_on_hand` chỉnh tay. Tồn kho được tổng hợp trực tiếp từ view `v_stock_balance` trên bảng `stock_ledger` (chỉ thêm mới — append-only).
   - **Kế toán & Công nợ:** Không có cột `balance` hay `debt` chỉnh tay. Mọi phát sinh tiền/công nợ đi qua `journal_entries` & `journal_lines` và được tổng hợp qua view `v_account_balances` / `v_partner_balances`.
   - **Ràng buộc cân bằng Nợ/Có:** Constraint trigger `CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED` đảm bảo khi commit transaction, mọi bút toán đã post (`DRAFT` → `APPROVED` hoặc đảo) đều có `SUM(debit) = SUM(credit)` và `SUM(debit) > 0`.
2. **Vòng đời chứng từ (Document Lifecycle):**
   - `DRAFT`: Chỉ lưu chứng từ, có thể sửa, **không** ghi vào `stock_ledger` hay `journal_entries`.
   - `APPROVED`: Thực thi trong PostgreSQL transaction (RPC `approve_inventory_document`, `approve_commercial_document`, `approve_journal_entry`), tự động ghi `stock_ledger` và/hoặc `journal_entries` và khóa chỉnh sửa.
   - `CANCELLED`: Không bao giờ xóa cứng (`DELETE`). Chuyển sang `CANCELLED` bằng RPC sẽ sinh **bút toán đảo** (âm lượng / đảo Nợ-Có) tham chiếu `reversal_of_id` tới chứng từ gốc.
3. **Truy vết chứng từ (`document_links`):**
   - Mọi luồng kế thừa (`QUOTATION` → `SO` → `DELIVERY` → `SALES_INVOICE` → `SALES_RETURN`, hoặc `PO` → `RECEIPT` → `PURCHASE_INVOICE` → `PURCHASE_RETURN`, hay `PAYROLL` → `JOURNAL`) đều ghi liên kết `(source_doc_type, source_doc_id, target_doc_type, target_doc_id, link_type)`.

## 2. Cấu trúc thư mục dự án
```text
ecount-erp-clone/
├── AGENTS.md                         # Quy tắc cốt lõi dự án
├── PROGRESS.md                       # Theo dõi tiến độ từng module
├── docs/
│   └── ARCHITECTURE.md               # Kiến trúc & chuẩn thiết kế
├── supabase/
│   ├── migrations/
│   │   ├── 0001_core_system.sql      # Hệ thống, RBAC, Chi nhánh, Audit Log, document_links
│   │   ├── 0002_master_data.sql      # Danh mục nền
│   │   ├── 0003_inventory_mfg.sql    # Kho, stock_ledger, BOM, Lệnh sản xuất
│   │   ├── 0004_sales_purchase.sql   # Mua hàng & Bán hàng
│   │   ├── 0005_accounting_hr_gw.sql # Kế toán kép, TSCĐ, Nhân sự/Lương, Groupware
│   │   └── 0006_views_rpc_rls.sql    # Views động, RPC transaction, RLS policies
│   └── seed.sql                      # Dữ liệu mẫu khởi tạo
├── src/
│   ├── app/
│   │   ├── layout.tsx                # Root layout
│   │   ├── globals.css               # Tailwind + biến màu ECOUNT density
│   │   ├── page.tsx                  # Workspace đa tab phong cách ECOUNT
│   │   └── (modules)/...             # Các route tương ứng từng phân hệ (nếu cần deep-link)
│   ├── components/
│   │   ├── layout/
│   │   │   ├── ErpShell.tsx          # Khung chính: Topbar + Sidebar trái + Thanh tab + Vùng làm việc
│   │   │   ├── Sidebar.tsx           # Menu nhóm 7 phân hệ có thu gọn
│   │   │   └── TabBar.tsx            # Đa tab đồng thời trong app
│   │   ├── data-grid/
│   │   │   ├── ErpDataTable.tsx      # TanStack Table: lọc, sắp xếp, ẩn/hiện cột, Xuất Excel (xlsx)
│   │   │   └── ErpEntryGrid.tsx      # Lưới nhập liệu chứng từ: Tab/Enter nhảy ô, autocomplete mã hàng
│   │   └── modules/                  # View nội dung cho từng tab phân hệ
│   ├── config/
│   │   └── navigation.ts             # Cây menu 7 phân hệ & đăng ký tab
│   ├── data/
│   │   └── mockData.ts               # Dữ liệu mẫu an toàn khi chưa kết nối Supabase
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts             # Browser client
│   │   │   └── server.ts             # Server client
│   │   ├── excel.ts                  # Helper xuất Excel bằng SheetJS (xlsx)
│   │   ├── format.ts                 # Định dạng số tiền, ngày tháng, trạng thái
│   │   └── utils.ts                  # cn() helper
│   ├── store/
│   │   └── tabStore.ts               # Quản lý trạng thái mở/đóng/chuyển tab in-app
│   └── types/
│       └── erp.ts                    # TypeScript strict types phản ánh DB schema
├── .env.example
├── next.config.ts
├── postcss.config.mjs
├── tsconfig.json
└── package.json
```

## 3. Quy ước UI/UX ECOUNT
- Cỡ chữ compact (`12px–13px`), padding bảng nhỏ gọn (`py-1.5 px-2`), đường kẻ rõ nét (`border-slate-200`).
- Tông màu nghiệp vụ: Xanh navy/slate đậm (`#1e3a5f`) cho header/sidebar nhóm, xanh dương ECOUNT (`#2563eb`) cho action chính, badge trạng thái rõ ràng (`DRAFT` xám/vàng, `APPROVED` xanh lá, `CANCELLED` đỏ).
- Mọi danh sách bắt buộc dùng `ErpDataTable` (có search/filter, toggle cột, nút Xuất Excel).
- Mọi màn hình nhập chứng từ bắt buộc dùng `ErpEntryGrid` (Tab/Enter nhảy ô, Enter ở ô cuối thêm dòng mới, autocomplete theo mã/tên hàng hóa).
