# Dự án: ECOUNT ERP Clone

## Mục tiêu
Xây dựng web app ERP nội bộ cho các phân hệ trong phạm vi giống ECOUNT:
1. Hệ thống & Phân quyền (RBAC, Audit Log, Chi nhánh)
2. Danh mục nền (Hàng hóa, Kho, Khách hàng/NCC, Tài khoản kế toán, Quỹ/Ngân hàng)
3. Kho & Sản xuất (Nhập/Xuất/Chuyển/Kiểm kê, BOM, Lệnh sản xuất)
4. Mua hàng & Bán hàng (Báo giá → Đơn hàng → Giao/Nhận → Hóa đơn → Trả hàng)
5. Kế toán kép & Công nợ (Thu/Chi, Nợ/Có, TSCĐ, Báo cáo nội bộ)
6. Nhân sự & Tiền lương — OUT OF SCOPE (không làm giao diện/nghiệp vụ; giữ nguyên dữ liệu DB hiện có)
7. Groupware & Phê duyệt (Trình ký nhiều cấp, Bảng tin, Lịch)

## Tech Stack
- Frontend: Next.js (App Router) + TypeScript (strict) + Tailwind CSS
- Bảng dữ liệu: TanStack Table + SheetJS (xlsx)
- Backend / DB: Supabase (PostgreSQL + Auth + RLS)

## Quy tắc cốt lõi (KHÔNG ĐƯỢC VI PHẠM)
1. **Không lưu tồn kho hay công nợ tĩnh có thể sửa tay.** Mọi biến động kho phải ghi qua `stock_ledger`; mọi bút toán tài chính phải ghi qua `journal_entries` & `journal_lines` với ràng buộc `SUM(debit) = SUM(credit)`.
2. **Trạng thái chứng từ:** `DRAFT` (nháp, không ghi sổ cái) → `APPROVED` (ghi sổ cái trong PostgreSQL transaction) → `CANCELLED` (sinh bút toán đảo, không xóa cứng).
3. **Liên kết chứng từ:** Mọi luồng kế thừa (Báo giá → PO/SO → Phiếu kho → Hóa đơn) phải lưu vào bảng `document_links`.
4. **Phong cách UI ECOUNT:** Gọn, mật độ thông tin cao, sidebar trái theo nhóm phân hệ đang trong phạm vi, hỗ trợ mở nhiều tab làm việc đồng thời (in-app tabs), form nhập liệu dạng lưới (Tab/Enter nhảy ô, autocomplete mã hàng), mọi danh sách đều có lọc + ẩn/hiện cột + Xuất Excel.
5. **Quy trình làm việc:** Luôn cập nhật `PROGRESS.md` sau khi hoàn thành mỗi module. Không tự ý sửa cấu trúc bảng đã chốt mà không hỏi trước.
