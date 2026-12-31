# PROGRESS - ECOUNT ERP Clone

Cập nhật lần cuối: 2026-12-31

## Trạng thái tổng thể
- [x] **Nâng cấp UI/UX ERP:** chuẩn hóa workspace, app shell/sidebar/tabbar, tìm nhanh màn hình Ctrl+K có lọc RBAC, bảng dữ liệu sticky cột thao tác và badge semantic; cải thiện cuộn ngang, statusbar và footer tổng kết cho các form chứng từ. Không thay đổi logic nghiệp vụ, schema/RPC/RBAC hoặc migration.
- [x] Khởi tạo `AGENTS.md` và `PROGRESS.md`
- [x] Tài liệu kiến trúc & quy chuẩn cơ sở dữ liệu (`docs/ARCHITECTURE.md`)
- [x] Cấu hình Next.js (App Router) + TypeScript (strict) + Tailwind CSS
- [x] Tạo project Supabase `ecount-erp` (`hbpwoxihwiczfwnaxtuv`, region `ap-southeast-1`) & chạy migrations `0001` → `0007` + `seed.sql`; migrations cục bộ `0008`–`0011` đang chờ áp dụng
- [x] Tạo `.env.local` (publishable key) và generate TypeScript types từ database thực (`src/types/database.types.ts`)
- [x] Thêm `/login` (Supabase Auth), `middleware.ts` bảo vệ route nội bộ, `AuthContext.tsx`
- [x] **Bước 1 hoàn tất:** Chuyển toàn bộ phân hệ **1. Hệ thống & Phân quyền** sang Supabase thật:
  - `1.1 Chi nhánh` (`BranchesAdminView.tsx`): CRUD thật trên `public.branches`
  - `1.2 Tài khoản & RBAC` (`RbacAdminView.tsx` + `/api/admin/users`): tạo nhân viên, tạo/sửa/xóa vai trò, quản lý các quyền thuộc phân hệ trong phạm vi, gán vai trò/chi nhánh, khóa/mở khóa tài khoản
  - `1.3 Audit Log` (`AuditLogLiveView.tsx`): đọc trực tiếp từ `public.audit_logs`
- [x] Áp dụng kiểm tra quyền thật trên UI (Sidebar, Tab guard, nút Xuất Excel, Thêm/Sửa/Xóa/Lưu nháp/Duyệt) & bật RLS chuẩn trên Supabase (`app_private.has_permission`)
- [x] Tạo tài khoản Admin mặc định để kiểm thử (`admin@ecount.local`)
- [x] Hoàn thiện 3.5 Lệnh sản xuất trên Supabase: lưu/sửa NVL snapshot qua `save_production_order`, duyệt/hủy qua RPC giao dịch; client chỉ SELECT `production_order_lines`. Migration `0008_production_orders.sql` cần được áp dụng lên Supabase trước khi sử dụng.
- [x] Kết nối 3.4 BOM với `boms`/`bom_lines`; validate thành phẩm, vật tư và số lượng, kiểm tra kết quả ghi trước khi báo thành công. Không sửa schema/migration.
- [x] Kết nối cụm Mua–Bán 4.1–4.4 với `commercial_documents`, `commercial_document_lines`, `document_links`; mọi ghi/lưu/duyệt/hủy/kế thừa qua RPC, client chỉ đọc trực tiếp. Migration `0009_commercial_documents.sql` cần được áp dụng trên Supabase trước khi sử dụng.
- [x] Kết nối Phân hệ 5 với Supabase: Thu/Chi và bút toán lưu qua `save_journal_entry`, duyệt/hủy qua RPC riêng; nhật ký và báo cáo đọc `journal_entries`, `journal_lines`, `v_account_balances`, `v_partner_balances`. Không có bảng `cash_bank_documents`; Thu/Chi được biểu diễn bằng loại bút toán và dòng quỹ/ngân hàng.
- [x] Kết nối các màn hình kho 3.1–3.3 với Supabase: lưu nháp vào `inventory_documents`/`inventory_document_lines`, duyệt/hủy qua RPC hiện có và đọc tồn kho từ `v_stock_balance`; không ghi trực tiếp vào `stock_ledger`, không sửa schema/migration.

- [x] Đưa Nhân sự & Tiền lương ra `OUT OF SCOPE`: gỡ menu, tab, placeholder và mock khỏi UI; không xóa hoặc sửa bảng HR hiện có trên Supabase.
- [x] Hoàn thiện luồng phê duyệt nội bộ nhiều cấp trên Supabase (phiếu nháp, gửi, duyệt/từ chối, hủy, lịch sử/timeline, lọc và Excel) với RBAC/RLS; migration `0011_internal_approvals.sql` cần được áp dụng trước khi sử dụng.

## Lộ trình chi tiết theo phân hệ

| # | Phân hệ | Trạng thái | Ghi chú |
|---|---------|------------|---------|
| 0 | Core Shell & Database Schema | `DONE` | Schema `0001`–`0007` đã chạy trên Supabase `ecount-erp`; migrations cục bộ `0008`–`0011` cần được áp dụng |
| 1 | Hệ thống & Phân quyền (RBAC, Audit Log, Chi nhánh) | `LIVE` | 100% Supabase thật (Chi nhánh, Tài khoản/RBAC, Audit Log, RLS, `/login`, middleware) |
| 2 | Danh mục nền (Hàng hóa, Kho, KH/NCC, TK Kế toán, Quỹ/NH) | `LIVE` | 2.1–2.5 đã nối UI CRUD/đọc dữ liệu Supabase theo quyền `master.*` |
| 3 | Kho & Sản xuất (Phiếu kho, BOM, Lệnh SX) | `IN PROGRESS` | 3.1–3.3 đọc/ghi Supabase. 3.4 BOM dùng `boms`/`bom_lines`; 3.5 dùng `save_production_order`, `approve_production_order`, `cancel_production_order`, client chỉ đọc `production_order_lines`. Cần áp dụng migration `0008` cho 3.5 |
| 4 | Mua hàng & Bán hàng (Báo giá → PO/SO → Giao/Nhận → HĐ → Trả) | `IN PROGRESS` | Dùng RPC lưu/duyệt/hủy/kế thừa; danh sách và `document_links` đọc từ Supabase. Form kiểm tra UUID tham chiếu, số lượng, đơn giá, VAT và tổng tiền. Cần áp dụng migration `0009` |
| 5 | Kế toán kép & Công nợ (Thu/Chi, Nợ/Có, TSCĐ, Báo cáo) | `IN PROGRESS` | Thu/Chi và bút toán dùng RPC, kiểm tra Nợ = Có; nhật ký đọc bảng bút toán, báo cáo và KPI công nợ đọc views Supabase theo chi nhánh. Cần áp dụng migration `0010_accounting_transactions.sql`; quản lý TSCĐ vẫn scaffold |
| 6 | Nhân sự & Tiền lương | `OUT OF SCOPE` | Đã gỡ menu, tab, RBAC UI và scaffold frontend; các bảng hiện hữu `employees`, `attendances`, `leave_requests`, `payrolls`, `payroll_lines` được giữ nguyên, không drop |
| 7 | Groupware & Phê duyệt | `PARTIAL` | Luồng phê duyệt nội bộ nối Supabase thật; migration `0011_internal_approvals.sql` cần áp dụng. Bảng tin và lịch vẫn scaffold |

## Nhật ký thay đổi
- **2026-12-31:** Sửa autocomplete Mã hàng ở 3.1: mỗi dòng có UUID riêng, dropdown và từ khóa gắn theo `row.id`, lọc toàn bộ hàng hóa đang hoạt động theo mã/tên; menu dùng portal với tọa độ viewport để tránh bị cắt bởi vùng cuộn của bảng. Chọn hàng giữ dropdown mở qua `onMouseDown` và tự điền tên, ĐVT, đơn giá vốn. `npx tsc --noEmit` và `npm run build` thành công.
- **2026-12-31:** Bổ sung mô hình 4 kho chính + 2 kho trung chuyển: khởi tạo idempotent sáu mã kho qua INSERT được RLS bảo vệ, phân loại theo quy ước mã với badge/bộ lọc ở danh mục, danh sách phiếu và tồn kho. Chuyển kho có gợi ý cho hai bước; danh sách phiếu có thể mở bước 2 với kho, mặt hàng, số lượng/lô và giá vốn từ bước 1 đã duyệt được điền sẵn để kiểm tra. Duyệt/hủy tiếp tục qua RPC hiện có; tồn dương ở kho trung chuyển được cảnh báo. Không sửa schema/migration.
- **2026-12-31:** Rà soát Đợt 6: Dashboard chuyển KPI tồn kho từ fixture sang `v_stock_balance` có xử lý lỗi/phân quyền; bỏ thông báo lỗi thời nói các danh mục/chứng từ là dữ liệu mẫu. Kiểm tra update/delete trên các màn hình chi nhánh, kho, danh mục và RBAC để chỉ báo thành công khi Supabase xác nhận có dòng thực sự bị tác động. `src/data/mockData.ts` còn fixture không có nơi sử dụng trong UI; TSCĐ, bảng tin và lịch vẫn là placeholder. Không sửa schema/migration.
- **2026-12-31:** Hoàn thiện kiểm tra phía form Kế toán/Thu–Chi: UUID tùy chọn gửi `null`, mỗi dòng chỉ có một bên tiền dương (tối đa 2 số lẻ), tài khoản/đối tượng/quỹ hợp lệ, Thu/Chi phải gắn quỹ/ngân hàng và tổng Nợ = Có trong giới hạn DB. Lưu qua RPC và chỉ báo thành công khi trả mã bút toán; KPI công nợ Dashboard đọc `v_partner_balances`. Không có `cash_bank_documents`; không sửa migration. `npx tsc --noEmit`, `npm run build`, `git diff --check` thành công.
- **2026-12-31:** Hoàn thiện 4.1–4.4 trên Supabase Live theo bảng/RPC hiện có. Client chỉ SELECT ba bảng thương mại/liên kết; lưu, duyệt, hủy và tạo liên kết dùng RPC. Thêm kiểm tra đối tác/hàng/kho đang hoạt động, số lượng/đơn giá/VAT, tổng tiền và xác nhận mã chứng từ RPC trước khi báo thành công. Không sửa migration; `npx tsc --noEmit` và `npm run build` thành công.
- **2026-12-31:** Hoàn thiện 3.4–3.5 trên Supabase Live theo bảng/RPC hiện có. BOM kiểm tra thành phẩm/vật tư hoạt động, định mức dương và xác nhận bản ghi thực sự được cập nhật/xóa/kích hoạt; lệnh sản xuất kiểm tra BOM, hàng hóa, kho và dòng NVL, mọi ghi `production_order_lines` chỉ qua RPC. Không sửa migration; `npx tsc --noEmit` và `npm run build` thành công.
- **2026-12-31:** Chuyển 3.1–3.3 khỏi mock sang Supabase Live. Form lưới tải kho/hàng hóa thật, lưu DRAFT vào `inventory_documents` và `inventory_document_lines`, chỉ báo thành công sau khi ghi xong; duyệt/hủy dùng `approve_inventory_document`/`cancel_inventory_document`, tồn kho đọc view `v_stock_balance`. Không gọi UPDATE/DELETE lên `stock_ledger`, không sửa migration/schema. `npx tsc --noEmit` và `npm run build` thành công.
- **2026-12-31:** Chuyển màn hình 2.2 Danh mục Kho sang Supabase Live: đọc `warehouses` kèm quan hệ `branches`, thêm modal tạo/sửa và bật-tắt trạng thái qua quyền `master.*`, tải lại dữ liệu sau ghi. Xác nhận migration hiện có policy SELECT/INSERT/UPDATE cho `warehouses`; không sửa schema/migration.
- **2026-12-30 (Lần 1):** Khởi tạo dự án `ecount-erp-clone`, `AGENTS.md`, `PROGRESS.md`, migrations `0001`–`0006` + `seed.sql`, UI shell ECOUNT.
- **2026-12-30 (Lần 2):** Tạo project Supabase `ecount-erp`, chạy migrations `0001`–`0008` + `seed.sql`, thêm `/login`, `middleware.ts`, `AuthContext.tsx`, `/api/admin/users`, `RbacAdminView.tsx`, siết RLS.
- **2026-12-30 (Lần 3):** Generate `src/types/database.types.ts` từ DB thực, typed Supabase client/server, chuyển `BranchesAdminView` & `AuditLogLiveView` sang Supabase thật, bổ sung chức năng sửa Vai trò, và seed tài khoản Admin mặc định (`admin@ecount.local`).
- **2026-12-30 (Lần 4):** Hoàn thiện UI danh sách và form lưới BOM 3.4 nối Supabase `boms`, `bom_lines` và danh mục `items`; thêm tìm kiếm/lọc/ẩn-hiện cột/xuất Excel, autocomplete NVL, CRUD và kiểm tra quyền `inventory.*`. Theo schema hiện hữu, ghi chú đầu BOM được lưu trong `boms.name`; BOM khởi tạo/chỉnh sửa ở trạng thái chưa kích hoạt và quyền Duyệt kích hoạt qua `is_active` do bảng không có cột trạng thái riêng.
- **2026-12-30 (Lần 5):** Hoàn thiện UI 3.5 Lệnh sản xuất với danh sách TanStack Table, lọc thành phẩm/kho/trạng thái, tìm kiếm, ẩn/hiện cột, xuất Excel; form lưới bung BOM theo tỷ lệ và hao hụt, cho sửa lượng NVL. Thêm migration `0008_production_orders.sql`: `production_order_lines` lưu snapshot; RPC lưu/duyệt/hủy thực hiện trong transaction, duyệt ghi xuất `PROD_ISSUE` + nhập `PROD_RECEIPT` vào ledger và hủy tạo bút toán đảo; xóa vật lý chỉ áp dụng DRAFT. Đã chạy `npm run typecheck` và `npm run build` thành công; migration chưa được áp dụng lên dự án Supabase.
- **2026-12-30 (Lần 6):** Hoàn thiện 4.1 form lưới báo giá/PO/SO; 4.2 danh sách có tìm kiếm, lọc loại/đối tác/trạng thái, ẩn/hiện cột, xuất Excel; 4.3 kế thừa theo chuỗi quotation → PO/SO → giao/nhận → hóa đơn → trả hàng, ghi và đảo kho trong RPC; 4.4 truy vết chuỗi `document_links`. Thêm migration `0009_commercial_documents.sql` cho RPC lưu/convert/duyệt/hủy nguyên tử, phân quyền `trade.*` tại DB và quyền đọc danh mục tham chiếu. `npm run typecheck` và `npm run build` đều thành công; cần áp dụng migration trên Supabase trước khi dùng.
- **2026-12-30 (Lần 7):** Thay mock Phân hệ 5 bằng form lập/sửa bút toán, Thu/Chi, sổ nhật ký chung có lọc và nút theo RBAC, cùng báo cáo số dư tài khoản/công nợ từ views Supabase. Tạo `0010_accounting_transactions.sql`: `save_journal_entry` xác thực và lưu header+dòng cân bằng trong transaction; duyệt/hủy kiểm tra quyền và chi nhánh, hủy APPROVED thêm journal đảo và liên kết `document_links`; chặn ghi trực tiếp, giới hạn đọc sổ theo chi nhánh, và sửa `v_account_balances` để loại DRAFT. Đã chạy tuần tự `npm run typecheck` và `npm run build`, cả hai thành công. Migration `0010` chưa được áp dụng lên Supabase.
