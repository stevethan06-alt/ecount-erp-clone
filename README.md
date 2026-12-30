# ECOUNT ERP Clone

Web app ERP nội bộ lấy cảm hứng từ **ECOUNT ERP**, tuân thủ các nguyên tắc cốt lõi trong [AGENTS.md](./AGENTS.md).

## Phân hệ
1. **Hệ thống & Phân quyền:** Chi nhánh, RBAC, Audit Log
2. **Danh mục nền:** Hàng hóa, Kho, Khách hàng/NCC, Tài khoản kế toán, Quỹ/Ngân hàng
3. **Kho & Sản xuất:** Phiếu Nhập/Xuất/Chuyển/Kiểm kê (`stock_ledger`), BOM, Lệnh sản xuất
4. **Mua hàng & Bán hàng:** Báo giá → Đơn hàng → Giao/Nhận → Hóa đơn → Trả hàng (`document_links`)
5. **Kế toán kép & Công nợ:** Bút toán Thu/Chi, Nợ/Có (`journal_entries` & `journal_lines`), TSCĐ, Báo cáo nội bộ
6. **Nhân sự & Tiền lương:** `OUT OF SCOPE`; không có trong giao diện/nghiệp vụ. Các bảng Supabase hiện hữu được giữ nguyên.
7. **Groupware & Phê duyệt:** Luồng đề xuất/phê duyệt nhiều cấp trên Supabase; Bảng tin và Lịch vẫn scaffold

## Bắt đầu nhanh

### 1. Cài đặt dependencies
```bash
npm install
```

### 2. Cấu hình Supabase
Sao chép `.env.example` thành `.env.local` và điền thông tin project Supabase:
```bash
cp .env.example .env.local
```

Chạy các migration trong thư mục `supabase/migrations/` theo đúng thứ tự:
1. `0001_core_system.sql`
2. `0002_master_data.sql`
3. `0003_inventory_mfg.sql`
4. `0004_sales_purchase.sql`
5. `0005_accounting_hr_gw.sql`
6. `0006_views_rpc_rls.sql`
7. `0007_rbac_auth_rls.sql`
8. `0008_production_orders.sql`
9. `0009_commercial_documents.sql`
10. `0010_accounting_transactions.sql`
11. `0011_internal_approvals.sql`
12. `supabase/seed.sql` (dữ liệu mẫu)

Các migration `0008`–`0011` cần được chạy thủ công trên Supabase theo thứ tự trước khi dùng các luồng tương ứng; ứng dụng không tự áp dụng migration.

### 3. Chạy ứng dụng
```bash
npm run dev
```

Mở `http://localhost:3000`. Khi chưa cấu hình `.env.local`, các màn hình scaffold dùng dữ liệu mẫu nội bộ (Mock Mode); luồng phê duyệt yêu cầu Supabase đã cấu hình và không dùng dữ liệu giả.

## Kiểm tra kiểu & build
```bash
npm run typecheck
npm run build
```

## Tài liệu liên quan
- [AGENTS.md](./AGENTS.md) — Quy tắc cốt lõi không được vi phạm
- [PROGRESS.md](./PROGRESS.md) — Nhật ký tiến độ từng module
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Kiến trúc tổng thể & quy ước UI
