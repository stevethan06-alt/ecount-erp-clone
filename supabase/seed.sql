-- =============================================================================
-- seed.sql
-- Dữ liệu khởi tạo mẫu cho ECOUNT ERP Clone
-- =============================================================================

INSERT INTO branches (code, name, address, tax_code)
VALUES
  ('HQ', 'Trụ sở chính TP.HCM', '123 Nguyễn Huệ, Q.1, TP.HCM', '0310000001'),
  ('HN', 'Chi nhánh Hà Nội', '45 Trần Duy Hưng, Cầu Giấy, Hà Nội', '0310000001-001')
ON CONFLICT (code) DO NOTHING;

INSERT INTO roles (code, name, description, is_system)
VALUES
  ('ADMIN', 'Quản trị hệ thống', 'Toàn quyền cấu hình và phê duyệt', TRUE),
  ('ACCOUNTANT', 'Kế toán viên', 'Lập và duyệt bút toán, báo cáo công nợ', TRUE),
  ('WAREHOUSE', 'Thủ kho', 'Lập phiếu nhập/xuất/chuyển kho, kiểm kê', TRUE),
  ('SALES', 'Kinh doanh', 'Báo giá, đơn bán hàng, giao hàng', TRUE),
  ('HR', 'Nhân sự', 'Hồ sơ NV, chấm công, bảng lương', TRUE)
ON CONFLICT (code) DO NOTHING;

-- Hệ thống tài khoản kế toán rút gọn (Thông tư 200/133)
INSERT INTO chart_of_accounts (code, name, account_group, normal_side, is_detail, track_partner)
VALUES
  ('111', 'Tiền mặt', 'ASSET', 'DEBIT', TRUE, FALSE),
  ('112', 'Tiền gửi ngân hàng', 'ASSET', 'DEBIT', TRUE, FALSE),
  ('131', 'Phải thu khách hàng', 'ASSET', 'DEBIT', TRUE, TRUE),
  ('133', 'Thuế GTGT được khấu trừ', 'ASSET', 'DEBIT', TRUE, FALSE),
  ('152', 'Nguyên liệu, vật liệu', 'ASSET', 'DEBIT', TRUE, FALSE),
  ('155', 'Thành phẩm', 'ASSET', 'DEBIT', TRUE, FALSE),
  ('156', 'Hàng hóa', 'ASSET', 'DEBIT', TRUE, FALSE),
  ('211', 'Tài sản cố định hữu hình', 'ASSET', 'DEBIT', TRUE, FALSE),
  ('214', 'Hao mòn tài sản cố định', 'ASSET', 'CREDIT', TRUE, FALSE),
  ('331', 'Phải trả người bán', 'LIABILITY', 'CREDIT', TRUE, TRUE),
  ('3331', 'Thuế GTGT phải nộp', 'LIABILITY', 'CREDIT', TRUE, FALSE),
  ('334', 'Phải trả người lao động', 'LIABILITY', 'CREDIT', TRUE, FALSE),
  ('411', 'Vốn đầu tư của chủ sở hữu', 'EQUITY', 'CREDIT', TRUE, FALSE),
  ('511', 'Doanh thu bán hàng', 'REVENUE', 'CREDIT', TRUE, FALSE),
  ('632', 'Giá vốn hàng bán', 'EXPENSE', 'DEBIT', TRUE, FALSE),
  ('642', 'Chi phí quản lý doanh nghiệp', 'EXPENSE', 'DEBIT', TRUE, FALSE)
ON CONFLICT (code) DO NOTHING;

-- Kho mẫu
INSERT INTO warehouses (branch_id, code, name, wh_type)
SELECT b.id, w.code, w.name, w.wh_type
FROM branches b
JOIN (VALUES
  ('KHO-TONG', 'Kho Tổng TP.HCM', 'STANDARD'),
  ('KHO-SX', 'Kho Nguyên Vật Liệu SX', 'FACTORY'),
  ('KHO-HN', 'Kho Chi Nhánh Hà Nội', 'STANDARD')
) AS w(code, name, wh_type) ON (b.code = 'HQ' AND w.code IN ('KHO-TONG', 'KHO-SX')) OR (b.code = 'HN' AND w.code = 'KHO-HN')
ON CONFLICT (code) DO NOTHING;

-- Hàng hóa mẫu
INSERT INTO items (code, name, spec, item_type, unit, standard_purchase_price, standard_sale_price, vat_rate, inventory_account_code, cogs_account_code, revenue_account_code, safety_stock)
VALUES
  ('HH-001', 'Bàn làm việc gỗ MDF', '120x60x75cm', 'FINISHED', 'Cái', 850000, 1450000, 10, '155', '632', '511', 15),
  ('HH-002', 'Ghế xoay văn phòng Ergonomic', 'Lưới đen, chân thép', 'GOODS', 'Cái', 1200000, 2150000, 10, '156', '632', '511', 10),
  ('NVL-001', 'Ván MDF phủ Melamine 18mm', '1220x2440mm', 'RAW_MATERIAL', 'Tấm', 380000, 0, 8, '152', '632', '511', 40),
  ('NVL-002', 'Khung chân sắt sơn tĩnh điện', 'Thép hộp 40x40', 'RAW_MATERIAL', 'Bộ', 240000, 0, 8, '152', '632', '511', 25),
  ('HH-003', 'Tủ hồ sơ sắt 2 cánh', '915x450x1830mm', 'GOODS', 'Cái', 1650000, 2600000, 10, '156', '632', '511', 8)
ON CONFLICT (code) DO NOTHING;

-- Khách hàng / NCC mẫu
INSERT INTO partners (code, name, partner_type, tax_code, phone, contact_person, payment_term_days, credit_limit)
VALUES
  ('KH-001', 'Công ty TNHH Công Nghệ Sao Việt', 'CUSTOMER', '0312345678', '0901234567', 'Nguyễn Minh Anh', 30, 500000000),
  ('KH-002', 'Công ty CP Thương Mại Bắc Nam', 'CUSTOMER', '0109876543', '0912345678', 'Trần Quốc Huy', 15, 300000000),
  ('NCC-001', 'Công ty TNHH Gỗ Công Nghiệp An Cường', 'SUPPLIER', '0301112223', '02838112233', 'Lê Hoàng Nam', 45, 0),
  ('NCC-002', 'Xưởng Cơ Khí Thép Thành Đạt', 'SUPPLIER', '0304445556', '0908887766', 'Phạm Văn Hùng', 30, 0)
ON CONFLICT (code) DO NOTHING;

-- Quỹ tiền mặt / Ngân hàng mẫu
INSERT INTO bank_accounts (branch_id, code, name, account_type, bank_name, account_number, gl_account_code)
SELECT b.id, a.code, a.name, a.account_type, a.bank_name, a.account_number, a.gl_account_code
FROM branches b
JOIN (VALUES
  ('TM-HQ', 'Quỹ tiền mặt trụ sở', 'CASH', NULL, NULL, '111'),
  ('NH-VCB', 'Vietcombank CN TP.HCM', 'BANK', 'Vietcombank', '0071001234567', '112')
) AS a(code, name, account_type, bank_name, account_number, gl_account_code) ON b.code = 'HQ'
ON CONFLICT (code) DO NOTHING;
