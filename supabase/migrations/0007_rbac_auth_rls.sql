-- =============================================================================
-- 0007_rbac_auth_rls.sql
-- Phân quyền RBAC chi tiết (7 phân hệ x 6 hành động: view/create/edit/delete/approve/export)
-- Helper bảo mật trong schema `app_private` (không expose qua Data API)
-- Views dùng `security_invoker = true`
-- Tự động tạo `user_profiles` khi có user mới trong `auth.users`
-- =============================================================================

-- 1. Schema nội bộ cho helper authorization (không expose qua PostgREST)
CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;
REVOKE ALL ON SCHEMA app_private FROM anon;
GRANT USAGE ON SCHEMA app_private TO authenticated;

-- 2. Các hàm kiểm tra quyền (SECURITY DEFINER cô lập trong app_private)
CREATE OR REPLACE FUNCTION app_private.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, app_private
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    JOIN public.roles r ON r.id = up.role_id
    WHERE up.id = (SELECT auth.uid())
      AND up.is_active = TRUE
      AND r.code = 'ADMIN'
  );
$$;

CREATE OR REPLACE FUNCTION app_private.has_permission(p_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, app_private
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    JOIN public.roles r ON r.id = up.role_id
    WHERE up.id = (SELECT auth.uid())
      AND up.is_active = TRUE
      AND (
        r.code = 'ADMIN'
        OR EXISTS (
          SELECT 1
          FROM public.role_permissions rp
          JOIN public.permissions p ON p.id = rp.permission_id
          WHERE rp.role_id = r.id
            AND p.code = p_code
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION app_private.current_branch_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, app_private
AS $$
  SELECT up.branch_id
  FROM public.user_profiles up
  WHERE up.id = (SELECT auth.uid())
    AND up.is_active = TRUE
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION app_private.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.has_permission(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.current_branch_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_permission(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.current_branch_id() TO authenticated;

-- 3. Trigger tự động tạo user_profiles khi đăng ký/tạo tài khoản Auth
-- Lưu ý bảo mật: KHÔNG bao giờ đọc `raw_user_meta_data` để gán quyền.
-- Chỉ gán ADMIN tự động cho tài khoản ĐẦU TIÊN khi hệ thống chưa có ai,
-- hoặc khi server truyền `raw_app_meta_data->>'role_code'` bằng service_role.
CREATE OR REPLACE FUNCTION app_private.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_has_any_profile BOOLEAN;
  v_role_id UUID;
  v_branch_id UUID;
  v_app_role_code TEXT;
  v_app_branch_id TEXT;
  v_full_name TEXT;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.user_profiles) INTO v_has_any_profile;

  v_app_role_code := NEW.raw_app_meta_data ->> 'role_code';
  v_app_branch_id := NEW.raw_app_meta_data ->> 'branch_id';
  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_app_meta_data ->> 'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    split_part(NEW.email, '@', 1)
  );

  IF v_app_role_code IS NOT NULL AND v_app_role_code <> '' THEN
    SELECT id INTO v_role_id FROM public.roles WHERE code = v_app_role_code LIMIT 1;
  ELSIF NOT v_has_any_profile THEN
    -- Bootstrap: user đầu tiên trở thành ADMIN
    SELECT id INTO v_role_id FROM public.roles WHERE code = 'ADMIN' LIMIT 1;
  ELSE
    SELECT id INTO v_role_id FROM public.roles WHERE code = 'VIEWER' LIMIT 1;
  END IF;

  IF v_app_branch_id IS NOT NULL AND v_app_branch_id <> '' THEN
    BEGIN
      v_branch_id := v_app_branch_id::UUID;
    EXCEPTION WHEN OTHERS THEN
      v_branch_id := NULL;
    END;
  END IF;

  IF v_branch_id IS NULL THEN
    SELECT id INTO v_branch_id FROM public.branches WHERE code = 'HQ' LIMIT 1;
  END IF;

  INSERT INTO public.user_profiles (id, full_name, email, branch_id, role_id, is_active)
  VALUES (NEW.id, v_full_name, NEW.email, v_branch_id, v_role_id, TRUE)
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.user_profiles.full_name);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION app_private.handle_new_auth_user();

-- 4. Seed vai trò VIEWER và ma trận 42 quyền chi tiết (7 phân hệ x 6 hành động)
INSERT INTO public.roles (code, name, description, is_system)
VALUES
  ('VIEWER', 'Người xem (Mặc định)', 'Chỉ xem các dữ liệu cơ bản, chờ Admin cấp quyền', TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.permissions (code, module, description)
VALUES
  -- 1. Hệ thống & Phân quyền
  ('system.view',    'system',     'Xem Hệ thống & Phân quyền'),
  ('system.create',  'system',     'Thêm tài khoản / vai trò / chi nhánh'),
  ('system.edit',    'system',     'Sửa vai trò / gán quyền / cập nhật chi nhánh'),
  ('system.delete',  'system',     'Xóa / vô hiệu hóa vai trò / chi nhánh'),
  ('system.approve', 'system',     'Phê duyệt thiết lập hệ thống'),
  ('system.export',  'system',     'Xuất Excel danh sách hệ thống / Audit Log'),
  -- 2. Danh mục nền
  ('master.view',    'master',     'Xem Danh mục nền'),
  ('master.create',  'master',     'Thêm hàng hóa / kho / KH-NCC / TK / quỹ'),
  ('master.edit',    'master',     'Sửa Danh mục nền'),
  ('master.delete',  'master',     'Xóa Danh mục nền'),
  ('master.approve', 'master',     'Phê duyệt Danh mục nền'),
  ('master.export',  'master',     'Xuất Excel Danh mục nền'),
  -- 3. Kho & Sản xuất
  ('inventory.view',    'inventory', 'Xem Kho & Sản xuất'),
  ('inventory.create',  'inventory', 'Lập phiếu kho / BOM / lệnh SX'),
  ('inventory.edit',    'inventory', 'Sửa chứng từ nháp Kho & SX'),
  ('inventory.delete',  'inventory', 'Hủy chứng từ kho (bút toán đảo)'),
  ('inventory.approve', 'inventory', 'Duyệt phiếu kho ghi stock_ledger'),
  ('inventory.export',  'inventory', 'Xuất Excel Kho & Tồn kho'),
  -- 4. Mua hàng & Bán hàng
  ('trade.view',    'trade',       'Xem Mua hàng & Bán hàng'),
  ('trade.create',  'trade',       'Lập báo giá / PO / SO / hóa đơn'),
  ('trade.edit',    'trade',       'Sửa chứng từ nháp Mua/Bán'),
  ('trade.delete',  'trade',       'Hủy chứng từ Mua/Bán'),
  ('trade.approve', 'trade',       'Duyệt chứng từ Mua/Bán'),
  ('trade.export',  'trade',       'Xuất Excel Mua/Bán & liên kết'),
  -- 5. Kế toán kép & Công nợ
  ('accounting.view',    'accounting', 'Xem Kế toán & Công nợ'),
  ('accounting.create',  'accounting', 'Lập bút toán Nợ/Có & TSCĐ'),
  ('accounting.edit',    'accounting', 'Sửa bút toán nháp'),
  ('accounting.delete',  'accounting', 'Hủy bút toán (sinh bút toán đảo)'),
  ('accounting.approve', 'accounting', 'Duyệt bút toán ghi sổ cái'),
  ('accounting.export',  'accounting', 'Xuất Excel Kế toán & Báo cáo'),
  -- 6. Nhân sự & Tiền lương
  ('hr.view',    'hr',             'Xem Nhân sự & Tiền lương'),
  ('hr.create',  'hr',             'Thêm nhân viên / chấm công / bảng lương'),
  ('hr.edit',    'hr',             'Sửa hồ sơ NV / chấm công / lương nháp'),
  ('hr.delete',  'hr',             'Hủy bảng lương / nghỉ phép'),
  ('hr.approve', 'hr',             'Duyệt nghỉ phép / kết chuyển lương'),
  ('hr.export',  'hr',             'Xuất Excel Nhân sự & Lương'),
  -- 7. Groupware & Phê duyệt
  ('groupware.view',    'groupware', 'Xem Groupware & Phê duyệt'),
  ('groupware.create',  'groupware', 'Tạo trình ký / bảng tin / lịch'),
  ('groupware.edit',    'groupware', 'Sửa trình ký nháp / bài viết / lịch'),
  ('groupware.delete',  'groupware', 'Hủy trình ký / xóa bài viết'),
  ('groupware.approve', 'groupware', 'Phê duyệt yêu cầu trình ký'),
  ('groupware.export',  'groupware', 'Xuất Excel danh sách trình ký')
ON CONFLICT (code) DO UPDATE
  SET module = EXCLUDED.module,
      description = EXCLUDED.description;

-- Gán toàn quyền cho ADMIN
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.code = 'ADMIN'
ON CONFLICT DO NOTHING;

-- Quyền mặc định cho ACCOUNTANT
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'master.view', 'master.create', 'master.edit', 'master.export',
  'inventory.view', 'inventory.export',
  'trade.view', 'trade.export',
  'accounting.view', 'accounting.create', 'accounting.edit', 'accounting.delete', 'accounting.approve', 'accounting.export',
  'hr.view', 'hr.export',
  'groupware.view', 'groupware.create', 'groupware.approve'
)
WHERE r.code = 'ACCOUNTANT'
ON CONFLICT DO NOTHING;

-- Quyền mặc định cho WAREHOUSE
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'master.view',
  'inventory.view', 'inventory.create', 'inventory.edit', 'inventory.approve', 'inventory.export',
  'trade.view',
  'groupware.view', 'groupware.create'
)
WHERE r.code = 'WAREHOUSE'
ON CONFLICT DO NOTHING;

-- Quyền mặc định cho SALES
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'master.view', 'master.create', 'master.edit',
  'inventory.view',
  'trade.view', 'trade.create', 'trade.edit', 'trade.export',
  'groupware.view', 'groupware.create'
)
WHERE r.code = 'SALES'
ON CONFLICT DO NOTHING;

-- Quyền mặc định cho HR
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'master.view',
  'hr.view', 'hr.create', 'hr.edit', 'hr.approve', 'hr.export',
  'groupware.view', 'groupware.create'
)
WHERE r.code = 'HR'
ON CONFLICT DO NOTHING;

-- Quyền mặc định cho VIEWER (chỉ xem cơ bản)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'master.view', 'inventory.view', 'trade.view', 'groupware.view'
)
WHERE r.code = 'VIEWER'
ON CONFLICT DO NOTHING;

-- 5. Chuyển toàn bộ Views sang security_invoker = true (không bypass RLS)
ALTER VIEW public.v_stock_balance SET (security_invoker = true);
ALTER VIEW public.v_account_balances SET (security_invoker = true);
ALTER VIEW public.v_partner_balances SET (security_invoker = true);

-- 6. RPC kiểm tra quyền bên trong transaction duyệt/hủy chứng từ
CREATE OR REPLACE FUNCTION public.approve_inventory_document(p_document_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_doc public.inventory_documents%ROWTYPE;
  v_line public.inventory_document_lines%ROWTYPE;
  v_line_count INT := 0;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('inventory.approve') THEN
    RAISE EXCEPTION 'Bạn không có quyền inventory.approve để duyệt phiếu kho.';
  END IF;

  SELECT * INTO v_doc
    FROM public.inventory_documents
   WHERE id = p_document_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy chứng từ kho %', p_document_id;
  END IF;
  IF v_doc.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Chỉ chứng từ DRAFT mới được duyệt (hiện tại: %)', v_doc.status;
  END IF;

  FOR v_line IN
    SELECT * FROM public.inventory_document_lines
     WHERE document_id = p_document_id
     ORDER BY line_no
  LOOP
    v_line_count := v_line_count + 1;

    IF v_doc.doc_type IN ('IN', 'PROD_RECEIPT') THEN
      INSERT INTO public.stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, v_doc.doc_type,
        v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
        ABS(v_line.qty), 0, v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), (SELECT auth.uid())
      );
    ELSIF v_doc.doc_type IN ('OUT', 'PROD_ISSUE') THEN
      INSERT INTO public.stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, v_doc.doc_type,
        v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
        0, ABS(v_line.qty), v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), (SELECT auth.uid())
      );
    ELSIF v_doc.doc_type = 'TRANSFER' THEN
      INSERT INTO public.stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, 'TRANSFER',
        v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
        0, ABS(v_line.qty), v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), (SELECT auth.uid())
      );
      INSERT INTO public.stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, 'TRANSFER',
        v_doc.to_warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
        ABS(v_line.qty), 0, v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), (SELECT auth.uid())
      );
    ELSIF v_doc.doc_type = 'ADJUST' THEN
      IF v_line.qty > 0 THEN
        INSERT INTO public.stock_ledger (
          branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
          warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
        ) VALUES (
          v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, 'ADJUST',
          v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
          v_line.qty, 0, v_line.unit_cost, ROUND(v_line.qty * v_line.unit_cost, 2), (SELECT auth.uid())
        );
      ELSE
        INSERT INTO public.stock_ledger (
          branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
          warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
        ) VALUES (
          v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, 'ADJUST',
          v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
          0, ABS(v_line.qty), v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), (SELECT auth.uid())
        );
      END IF;
    END IF;
  END LOOP;

  IF v_line_count = 0 THEN
    RAISE EXCEPTION 'Chứng từ % chưa có dòng hàng hóa nào', v_doc.doc_no;
  END IF;

  UPDATE public.inventory_documents
     SET status = 'APPROVED', approved_by = (SELECT auth.uid()), approved_at = NOW()
   WHERE id = p_document_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (v_doc.branch_id, (SELECT auth.uid()), 'APPROVE', 'inventory_documents', v_doc.id, v_doc.doc_no);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_inventory_document(p_document_id UUID, p_reason TEXT DEFAULT 'Hủy chứng từ')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_doc public.inventory_documents%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('inventory.delete') THEN
    RAISE EXCEPTION 'Bạn không có quyền inventory.delete để hủy phiếu kho.';
  END IF;

  SELECT * INTO v_doc FROM public.inventory_documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy chứng từ kho %', p_document_id; END IF;
  IF v_doc.status = 'CANCELLED' THEN RAISE EXCEPTION 'Chứng từ % đã bị hủy trước đó', v_doc.doc_no; END IF;

  IF v_doc.status = 'APPROVED' THEN
    INSERT INTO public.stock_ledger (
      branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
      warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount,
      is_reversal, reversal_of_doc_id, created_by
    )
    SELECT
      sl.branch_id, CURRENT_DATE, sl.document_id, sl.document_line_id,
      sl.doc_no || '-REV', sl.doc_type, sl.warehouse_id, sl.item_id, sl.lot_no,
      sl.qty_out, sl.qty_in, sl.unit_cost, sl.amount, TRUE, sl.document_id, (SELECT auth.uid())
    FROM public.stock_ledger sl
    WHERE sl.document_id = p_document_id AND sl.is_reversal = FALSE;
  END IF;

  UPDATE public.inventory_documents
     SET status = 'CANCELLED', cancelled_by = (SELECT auth.uid()), cancelled_at = NOW(),
         reference_note = COALESCE(reference_note, '') || ' [CANCELLED: ' || p_reason || ']'
   WHERE id = p_document_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data)
  VALUES (v_doc.branch_id, (SELECT auth.uid()), 'CANCEL', 'inventory_documents', v_doc.id, v_doc.doc_no, jsonb_build_object('reason', p_reason));
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_journal_entry(p_entry_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_entry public.journal_entries%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('accounting.approve') THEN
    RAISE EXCEPTION 'Bạn không có quyền accounting.approve để duyệt bút toán.';
  END IF;

  SELECT * INTO v_entry FROM public.journal_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy bút toán %', p_entry_id; END IF;
  IF v_entry.status <> 'DRAFT' THEN RAISE EXCEPTION 'Chỉ bút toán DRAFT mới được duyệt (hiện tại: %)', v_entry.status; END IF;

  UPDATE public.journal_entries
     SET status = 'APPROVED', approved_by = (SELECT auth.uid()), approved_at = NOW()
   WHERE id = p_entry_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (v_entry.branch_id, (SELECT auth.uid()), 'APPROVE', 'journal_entries', v_entry.id, v_entry.entry_no);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_journal_entry(p_entry_id UUID, p_reason TEXT DEFAULT 'Hủy bút toán')
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_entry public.journal_entries%ROWTYPE;
  v_rev_id UUID;
  v_rev_no VARCHAR(40);
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('accounting.delete') THEN
    RAISE EXCEPTION 'Bạn không có quyền accounting.delete để hủy bút toán.';
  END IF;

  SELECT * INTO v_entry FROM public.journal_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy bút toán %', p_entry_id; END IF;
  IF v_entry.status = 'CANCELLED' THEN RAISE EXCEPTION 'Bút toán % đã bị hủy trước đó', v_entry.entry_no; END IF;

  IF v_entry.status = 'APPROVED' THEN
    v_rev_no := v_entry.entry_no || '-REV';
    INSERT INTO public.journal_entries (
      branch_id, entry_no, entry_date, entry_type, description,
      source_doc_type, source_doc_id, status, reversal_of_id,
      approved_by, approved_at, created_by
    ) VALUES (
      v_entry.branch_id, v_rev_no, CURRENT_DATE, 'REVERSAL',
      'Đảo bút toán ' || v_entry.entry_no || ': ' || p_reason,
      v_entry.source_doc_type, v_entry.source_doc_id, 'APPROVED', v_entry.id,
      (SELECT auth.uid()), NOW(), (SELECT auth.uid())
    ) RETURNING id INTO v_rev_id;

    INSERT INTO public.journal_lines (
      entry_id, line_no, account_code, partner_id, bank_account_id,
      debit, credit, description
    )
    SELECT v_rev_id, line_no, account_code, partner_id, bank_account_id,
           credit, debit, 'Đảo: ' || COALESCE(description, '')
    FROM public.journal_lines WHERE entry_id = p_entry_id;

    INSERT INTO public.document_links (
      branch_id, source_doc_type, source_doc_id, source_doc_no,
      target_doc_type, target_doc_id, target_doc_no, link_type, note, created_by
    ) VALUES (
      v_entry.branch_id, 'JOURNAL', v_entry.id, v_entry.entry_no,
      'JOURNAL', v_rev_id, v_rev_no, 'REVERSES', p_reason, (SELECT auth.uid())
    );
  END IF;

  UPDATE public.journal_entries
     SET status = 'CANCELLED', cancelled_by = (SELECT auth.uid()), cancelled_at = NOW()
   WHERE id = p_entry_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data)
  VALUES (v_entry.branch_id, (SELECT auth.uid()), 'CANCEL', 'journal_entries', v_entry.id, v_entry.entry_no, jsonb_build_object('reason', p_reason, 'reversal_id', v_rev_id));

  RETURN v_rev_id;
END;
$$;

-- Thu hồi EXECUTE từ PUBLIC & anon cho RPC
REVOKE ALL ON FUNCTION public.approve_inventory_document(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_inventory_document(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_journal_entry(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_journal_entry(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_inventory_document(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_inventory_document(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_journal_entry(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_journal_entry(UUID, TEXT) TO authenticated;

-- 7. Siết lại toàn bộ RLS policies theo RBAC thực (loại bỏ USING (true) trên ghi)
DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (policyname LIKE 'auth_read_%' OR policyname LIKE 'auth_write_%' OR policyname LIKE 'auth_insert_%')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;

-- Đảm bảo quyền SQL cơ bản cho authenticated (RLS sẽ lọc từng dòng)
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- --- Phân hệ 1: Hệ thống & Phân quyền ---
-- branches: ai đã đăng nhập cũng đọc được để hiển thị chọn chi nhánh; ghi cần quyền system.*
CREATE POLICY branches_select ON public.branches FOR SELECT TO authenticated USING (true);
CREATE POLICY branches_insert ON public.branches FOR INSERT TO authenticated WITH CHECK (app_private.has_permission('system.create'));
CREATE POLICY branches_update ON public.branches FOR UPDATE TO authenticated USING (app_private.has_permission('system.edit')) WITH CHECK (app_private.has_permission('system.edit'));
CREATE POLICY branches_delete ON public.branches FOR DELETE TO authenticated USING (app_private.has_permission('system.delete'));

-- roles, permissions, role_permissions: user đọc được để frontend hiển thị tên vai trò/quyền; ghi cần system.*
CREATE POLICY roles_select ON public.roles FOR SELECT TO authenticated USING (true);
CREATE POLICY roles_insert ON public.roles FOR INSERT TO authenticated WITH CHECK (app_private.has_permission('system.create'));
CREATE POLICY roles_update ON public.roles FOR UPDATE TO authenticated USING (app_private.has_permission('system.edit')) WITH CHECK (app_private.has_permission('system.edit'));
CREATE POLICY roles_delete ON public.roles FOR DELETE TO authenticated USING (app_private.has_permission('system.delete') AND is_system = FALSE);

CREATE POLICY permissions_select ON public.permissions FOR SELECT TO authenticated USING (true);

CREATE POLICY role_permissions_select ON public.role_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY role_permissions_insert ON public.role_permissions FOR INSERT TO authenticated WITH CHECK (app_private.has_permission('system.edit') OR app_private.has_permission('system.create'));
CREATE POLICY role_permissions_delete ON public.role_permissions FOR DELETE TO authenticated USING (app_private.has_permission('system.edit') OR app_private.has_permission('system.delete'));

-- user_profiles: user xem hồ sơ chính mình, hoặc người có system.view xem tất cả; sửa vai trò cần system.edit
CREATE POLICY user_profiles_select ON public.user_profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR app_private.has_permission('system.view'));
CREATE POLICY user_profiles_insert ON public.user_profiles FOR INSERT TO authenticated
  WITH CHECK (app_private.has_permission('system.create'));
CREATE POLICY user_profiles_update ON public.user_profiles FOR UPDATE TO authenticated
  USING (app_private.has_permission('system.edit'))
  WITH CHECK (app_private.has_permission('system.edit'));

-- audit_logs: đọc cần system.view; ghi audit từ authenticated user
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO authenticated USING (app_private.has_permission('system.view'));
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (actor_id = (SELECT auth.uid()) OR actor_id IS NULL);

-- document_links & document_sequences
CREATE POLICY document_links_select ON public.document_links FOR SELECT TO authenticated
  USING (app_private.has_permission('trade.view') OR app_private.has_permission('inventory.view') OR app_private.has_permission('accounting.view'));
CREATE POLICY document_links_insert ON public.document_links FOR INSERT TO authenticated
  WITH CHECK (app_private.has_permission('trade.create') OR app_private.has_permission('inventory.create') OR app_private.has_permission('accounting.create'));

CREATE POLICY document_sequences_select ON public.document_sequences FOR SELECT TO authenticated USING (true);
CREATE POLICY document_sequences_write ON public.document_sequences FOR ALL TO authenticated
  USING (app_private.has_permission('system.edit'))
  WITH CHECK (app_private.has_permission('system.edit'));

-- --- Phân hệ 2: Danh mục nền ---
DO $$
DECLARE
  t TEXT;
  master_tables TEXT[] := ARRAY['item_categories', 'items', 'warehouses', 'partners', 'chart_of_accounts', 'bank_accounts'];
BEGIN
  FOREACH t IN ARRAY master_tables LOOP
    EXECUTE format('CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (app_private.has_permission(''master.view''))', t, t);
    EXECUTE format('CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (app_private.has_permission(''master.create''))', t, t);
    EXECUTE format('CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (app_private.has_permission(''master.edit'')) WITH CHECK (app_private.has_permission(''master.edit''))', t, t);
    EXECUTE format('CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (app_private.has_permission(''master.delete''))', t, t);
  END LOOP;
END $$;

-- --- Phân hệ 3: Kho & Sản xuất ---
DO $$
DECLARE
  t TEXT;
  inv_tables TEXT[] := ARRAY['inventory_documents', 'inventory_document_lines', 'boms', 'bom_lines', 'production_orders'];
BEGIN
  FOREACH t IN ARRAY inv_tables LOOP
    EXECUTE format('CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (app_private.has_permission(''inventory.view''))', t, t);
    EXECUTE format('CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (app_private.has_permission(''inventory.create''))', t, t);
    EXECUTE format('CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (app_private.has_permission(''inventory.edit'')) WITH CHECK (app_private.has_permission(''inventory.edit''))', t, t);
    EXECUTE format('CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (app_private.has_permission(''inventory.delete''))', t, t);
  END LOOP;
END $$;

CREATE POLICY stock_ledger_select ON public.stock_ledger FOR SELECT TO authenticated USING (app_private.has_permission('inventory.view'));
CREATE POLICY stock_ledger_insert ON public.stock_ledger FOR INSERT TO authenticated WITH CHECK (app_private.has_permission('inventory.approve'));

-- --- Phân hệ 4: Mua hàng & Bán hàng ---
DO $$
DECLARE
  t TEXT;
  trade_tables TEXT[] := ARRAY['commercial_documents', 'commercial_document_lines'];
BEGIN
  FOREACH t IN ARRAY trade_tables LOOP
    EXECUTE format('CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (app_private.has_permission(''trade.view''))', t, t);
    EXECUTE format('CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (app_private.has_permission(''trade.create''))', t, t);
    EXECUTE format('CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (app_private.has_permission(''trade.edit'')) WITH CHECK (app_private.has_permission(''trade.edit''))', t, t);
    EXECUTE format('CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (app_private.has_permission(''trade.delete''))', t, t);
  END LOOP;
END $$;

-- --- Phân hệ 5: Kế toán kép & Công nợ ---
DO $$
DECLARE
  t TEXT;
  acc_tables TEXT[] := ARRAY['journal_entries', 'journal_lines', 'fixed_assets'];
BEGIN
  FOREACH t IN ARRAY acc_tables LOOP
    EXECUTE format('CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (app_private.has_permission(''accounting.view''))', t, t);
    EXECUTE format('CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (app_private.has_permission(''accounting.create''))', t, t);
    EXECUTE format('CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (app_private.has_permission(''accounting.edit'')) WITH CHECK (app_private.has_permission(''accounting.edit''))', t, t);
    EXECUTE format('CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (app_private.has_permission(''accounting.delete''))', t, t);
  END LOOP;
END $$;

-- --- Phân hệ 6: Nhân sự & Tiền lương ---
DO $$
DECLARE
  t TEXT;
  hr_tables TEXT[] := ARRAY['employees', 'attendances', 'leave_requests', 'payrolls', 'payroll_lines'];
BEGIN
  FOREACH t IN ARRAY hr_tables LOOP
    EXECUTE format('CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (app_private.has_permission(''hr.view''))', t, t);
    EXECUTE format('CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (app_private.has_permission(''hr.create''))', t, t);
    EXECUTE format('CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (app_private.has_permission(''hr.edit'')) WITH CHECK (app_private.has_permission(''hr.edit''))', t, t);
    EXECUTE format('CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (app_private.has_permission(''hr.delete''))', t, t);
  END LOOP;
END $$;

-- --- Phân hệ 7: Groupware & Phê duyệt ---
DO $$
DECLARE
  t TEXT;
  gw_tables TEXT[] := ARRAY['approval_requests', 'approval_steps', 'announcements', 'calendar_events'];
BEGIN
  FOREACH t IN ARRAY gw_tables LOOP
    EXECUTE format('CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (app_private.has_permission(''groupware.view''))', t, t);
    EXECUTE format('CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (app_private.has_permission(''groupware.create''))', t, t);
    EXECUTE format('CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (app_private.has_permission(''groupware.edit'') OR app_private.has_permission(''groupware.approve'')) WITH CHECK (app_private.has_permission(''groupware.edit'') OR app_private.has_permission(''groupware.approve''))', t, t);
    EXECUTE format('CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (app_private.has_permission(''groupware.delete''))', t, t);
  END LOOP;
END $$;
