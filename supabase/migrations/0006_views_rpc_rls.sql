-- =============================================================================
-- 0006_views_rpc_rls.sql
-- Views tính động Tồn kho / Công nợ / Sổ cái
-- RPC Transaction cho DRAFT -> APPROVED -> CANCELLED (sinh bút toán đảo)
-- Row Level Security (RLS) cơ bản cho toàn bộ bảng
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. VIEWS TÍNH ĐỘNG (KHÔNG LƯU SỐ DƯ TĨNH)
-- -----------------------------------------------------------------------------

-- Tồn kho tức thời theo Kho + Hàng hóa + Lô
CREATE OR REPLACE VIEW v_stock_balance AS
SELECT
  sl.branch_id,
  sl.warehouse_id,
  w.code AS warehouse_code,
  w.name AS warehouse_name,
  sl.item_id,
  i.code AS item_code,
  i.name AS item_name,
  i.unit,
  sl.lot_no,
  SUM(sl.qty_in - sl.qty_out) AS qty_on_hand,
  SUM(CASE WHEN sl.qty_in > 0 THEN sl.amount ELSE -sl.amount END) AS stock_value,
  CASE
    WHEN SUM(sl.qty_in - sl.qty_out) > 0
      THEN ROUND(SUM(CASE WHEN sl.qty_in > 0 THEN sl.amount ELSE -sl.amount END) / SUM(sl.qty_in - sl.qty_out), 4)
    ELSE 0
  END AS avg_unit_cost,
  MAX(sl.txn_date) AS last_txn_date
FROM stock_ledger sl
JOIN warehouses w ON w.id = sl.warehouse_id
JOIN items i ON i.id = sl.item_id
GROUP BY
  sl.branch_id, sl.warehouse_id, w.code, w.name,
  sl.item_id, i.code, i.name, i.unit, sl.lot_no
HAVING SUM(sl.qty_in - sl.qty_out) <> 0;

-- Số dư tài khoản kế toán động
CREATE OR REPLACE VIEW v_account_balances AS
SELECT
  je.branch_id,
  coa.code AS account_code,
  coa.name AS account_name,
  coa.account_group,
  coa.normal_side,
  COALESCE(SUM(jl.debit), 0) AS total_debit,
  COALESCE(SUM(jl.credit), 0) AS total_credit,
  CASE
    WHEN coa.normal_side = 'DEBIT'
      THEN COALESCE(SUM(jl.debit - jl.credit), 0)
    ELSE COALESCE(SUM(jl.credit - jl.debit), 0)
  END AS balance
FROM chart_of_accounts coa
LEFT JOIN journal_lines jl ON jl.account_code = coa.code
LEFT JOIN journal_entries je ON je.id = jl.entry_id AND je.status IN ('APPROVED', 'CANCELLED')
GROUP BY je.branch_id, coa.code, coa.name, coa.account_group, coa.normal_side;

-- Công nợ theo Khách hàng / NCC (tính động từ journal_lines trên TK 131 / 331)
CREATE OR REPLACE VIEW v_partner_balances AS
SELECT
  je.branch_id,
  p.id AS partner_id,
  p.code AS partner_code,
  p.name AS partner_name,
  p.partner_type,
  jl.account_code,
  SUM(jl.debit) AS total_debit,
  SUM(jl.credit) AS total_credit,
  SUM(jl.debit - jl.credit) AS net_balance -- Dương: phải thu, Âm: phải trả
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN partners p ON p.id = jl.partner_id
WHERE je.status IN ('APPROVED', 'CANCELLED')
  AND jl.account_code IN ('131', '331')
GROUP BY je.branch_id, p.id, p.code, p.name, p.partner_type, jl.account_code;

-- -----------------------------------------------------------------------------
-- 2. RPC TRANSACTIONS: DRAFT -> APPROVED -> CANCELLED (ĐẢO BÚT TOÁN)
-- -----------------------------------------------------------------------------

-- Duyệt chứng từ kho -> Ghi sổ cái `stock_ledger` trong cùng 1 transaction
CREATE OR REPLACE FUNCTION approve_inventory_document(p_document_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc inventory_documents%ROWTYPE;
  v_line inventory_document_lines%ROWTYPE;
  v_line_count INT := 0;
BEGIN
  SELECT * INTO v_doc
    FROM inventory_documents
   WHERE id = p_document_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy chứng từ kho %', p_document_id;
  END IF;

  IF v_doc.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Chỉ chứng từ DRAFT mới được duyệt (hiện tại: %)', v_doc.status;
  END IF;

  FOR v_line IN
    SELECT * FROM inventory_document_lines
     WHERE document_id = p_document_id
     ORDER BY line_no
  LOOP
    v_line_count := v_line_count + 1;

    IF v_doc.doc_type IN ('IN', 'PROD_RECEIPT') THEN
      INSERT INTO stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, v_doc.doc_type,
        v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
        ABS(v_line.qty), 0, v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), auth.uid()
      );
    ELSIF v_doc.doc_type IN ('OUT', 'PROD_ISSUE') THEN
      INSERT INTO stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, v_doc.doc_type,
        v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
        0, ABS(v_line.qty), v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), auth.uid()
      );
    ELSIF v_doc.doc_type = 'TRANSFER' THEN
      -- Xuất kho nguồn
      INSERT INTO stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, 'TRANSFER',
        v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
        0, ABS(v_line.qty), v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), auth.uid()
      );
      -- Nhập kho đích
      INSERT INTO stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, 'TRANSFER',
        v_doc.to_warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
        ABS(v_line.qty), 0, v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), auth.uid()
      );
    ELSIF v_doc.doc_type = 'ADJUST' THEN
      IF v_line.qty > 0 THEN
        INSERT INTO stock_ledger (
          branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
          warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
        ) VALUES (
          v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, 'ADJUST',
          v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
          v_line.qty, 0, v_line.unit_cost, ROUND(v_line.qty * v_line.unit_cost, 2), auth.uid()
        );
      ELSE
        INSERT INTO stock_ledger (
          branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
          warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount, created_by
        ) VALUES (
          v_doc.branch_id, v_doc.doc_date, v_doc.id, v_line.id, v_doc.doc_no, 'ADJUST',
          v_doc.warehouse_id, v_line.item_id, COALESCE(v_line.lot_no, ''),
          0, ABS(v_line.qty), v_line.unit_cost, ROUND(ABS(v_line.qty) * v_line.unit_cost, 2), auth.uid()
        );
      END IF;
    END IF;
  END LOOP;

  IF v_line_count = 0 THEN
    RAISE EXCEPTION 'Chứng từ % chưa có dòng hàng hóa nào', v_doc.doc_no;
  END IF;

  UPDATE inventory_documents
     SET status = 'APPROVED',
         approved_by = auth.uid(),
         approved_at = NOW()
   WHERE id = p_document_id;

  INSERT INTO audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (v_doc.branch_id, auth.uid(), 'APPROVE', 'inventory_documents', v_doc.id, v_doc.doc_no);
END;
$$;

-- Hủy chứng từ kho đã duyệt -> Sinh bút toán đảo trong `stock_ledger` (KHÔNG xóa)
CREATE OR REPLACE FUNCTION cancel_inventory_document(p_document_id UUID, p_reason TEXT DEFAULT 'Hủy chứng từ')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc inventory_documents%ROWTYPE;
BEGIN
  SELECT * INTO v_doc
    FROM inventory_documents
   WHERE id = p_document_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy chứng từ kho %', p_document_id;
  END IF;

  IF v_doc.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Chứng từ % đã bị hủy trước đó', v_doc.doc_no;
  END IF;

  IF v_doc.status = 'APPROVED' THEN
    -- Sinh các dòng đảo chiều trực tiếp vào stock_ledger
    INSERT INTO stock_ledger (
      branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
      warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount,
      is_reversal, reversal_of_doc_id, created_by
    )
    SELECT
      sl.branch_id, CURRENT_DATE, sl.document_id, sl.document_line_id,
      sl.doc_no || '-REV', sl.doc_type,
      sl.warehouse_id, sl.item_id, sl.lot_no,
      sl.qty_out, sl.qty_in, sl.unit_cost, sl.amount,
      TRUE, sl.document_id, auth.uid()
    FROM stock_ledger sl
    WHERE sl.document_id = p_document_id AND sl.is_reversal = FALSE;
  END IF;

  UPDATE inventory_documents
     SET status = 'CANCELLED',
         cancelled_by = auth.uid(),
         cancelled_at = NOW(),
         reference_note = COALESCE(reference_note, '') || ' [CANCELLED: ' || p_reason || ']'
   WHERE id = p_document_id;

  INSERT INTO audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data)
  VALUES (v_doc.branch_id, auth.uid(), 'CANCEL', 'inventory_documents', v_doc.id, v_doc.doc_no, jsonb_build_object('reason', p_reason));
END;
$$;

-- Duyệt bút toán kế toán (deferred trigger kiểm tra SUM(debit) = SUM(credit))
CREATE OR REPLACE FUNCTION approve_journal_entry(p_entry_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry journal_entries%ROWTYPE;
BEGIN
  SELECT * INTO v_entry
    FROM journal_entries
   WHERE id = p_entry_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy bút toán %', p_entry_id;
  END IF;

  IF v_entry.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Chỉ bút toán DRAFT mới được duyệt (hiện tại: %)', v_entry.status;
  END IF;

  UPDATE journal_entries
     SET status = 'APPROVED',
         approved_by = auth.uid(),
         approved_at = NOW()
   WHERE id = p_entry_id;

  INSERT INTO audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (v_entry.branch_id, auth.uid(), 'APPROVE', 'journal_entries', v_entry.id, v_entry.entry_no);
END;
$$;

-- Hủy bút toán kế toán -> Sinh bút toán đảo Nợ/Có mới & ghi document_links
CREATE OR REPLACE FUNCTION cancel_journal_entry(p_entry_id UUID, p_reason TEXT DEFAULT 'Hủy bút toán')
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry journal_entries%ROWTYPE;
  v_rev_id UUID;
  v_rev_no VARCHAR(40);
BEGIN
  SELECT * INTO v_entry
    FROM journal_entries
   WHERE id = p_entry_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy bút toán %', p_entry_id;
  END IF;

  IF v_entry.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Bút toán % đã bị hủy trước đó', v_entry.entry_no;
  END IF;

  IF v_entry.status = 'APPROVED' THEN
    v_rev_no := v_entry.entry_no || '-REV';
    INSERT INTO journal_entries (
      branch_id, entry_no, entry_date, entry_type, description,
      source_doc_type, source_doc_id, status, reversal_of_id,
      approved_by, approved_at, created_by
    ) VALUES (
      v_entry.branch_id, v_rev_no, CURRENT_DATE, 'REVERSAL',
      'Đảo bút toán ' || v_entry.entry_no || ': ' || p_reason,
      v_entry.source_doc_type, v_entry.source_doc_id, 'APPROVED', v_entry.id,
      auth.uid(), NOW(), auth.uid()
    )
    RETURNING id INTO v_rev_id;

    -- Đảo Debit <-> Credit
    INSERT INTO journal_lines (
      entry_id, line_no, account_code, partner_id, bank_account_id,
      debit, credit, description
    )
    SELECT
      v_rev_id, line_no, account_code, partner_id, bank_account_id,
      credit, debit, 'Đảo: ' || COALESCE(description, '')
    FROM journal_lines
    WHERE entry_id = p_entry_id;

    INSERT INTO document_links (
      branch_id, source_doc_type, source_doc_id, source_doc_no,
      target_doc_type, target_doc_id, target_doc_no, link_type, note, created_by
    ) VALUES (
      v_entry.branch_id, 'JOURNAL', v_entry.id, v_entry.entry_no,
      'JOURNAL', v_rev_id, v_rev_no, 'REVERSES', p_reason, auth.uid()
    );
  END IF;

  UPDATE journal_entries
     SET status = 'CANCELLED',
         cancelled_by = auth.uid(),
         cancelled_at = NOW()
   WHERE id = p_entry_id;

  INSERT INTO audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data)
  VALUES (v_entry.branch_id, auth.uid(), 'CANCEL', 'journal_entries', v_entry.id, v_entry.entry_no, jsonb_build_object('reason', p_reason, 'reversal_id', v_rev_id));

  RETURN v_rev_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS) CƠ BẢN
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'branches', 'roles', 'permissions', 'role_permissions', 'user_profiles',
    'audit_logs', 'document_links', 'document_sequences',
    'item_categories', 'items', 'warehouses', 'partners', 'chart_of_accounts', 'bank_accounts',
    'inventory_documents', 'inventory_document_lines', 'stock_ledger',
    'boms', 'bom_lines', 'production_orders',
    'commercial_documents', 'commercial_document_lines',
    'journal_entries', 'journal_lines', 'fixed_assets',
    'employees', 'attendances', 'leave_requests', 'payrolls', 'payroll_lines',
    'approval_requests', 'approval_steps', 'announcements', 'calendar_events'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS auth_read_%I ON %I', t, t);
    EXECUTE format(
      'CREATE POLICY auth_read_%I ON %I FOR SELECT TO authenticated USING (true)',
      t, t
    );
  END LOOP;
END $$;

-- Chính sách ghi mẫu cho người dùng đã đăng nhập (cần siết thêm theo permission & branch khi triển khai thực tế)
CREATE POLICY auth_insert_stock_ledger ON stock_ledger FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY auth_insert_audit_logs ON audit_logs FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY auth_write_doc_links ON document_links FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY auth_write_inv_docs ON inventory_documents FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY auth_write_inv_lines ON inventory_document_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY auth_write_comm_docs ON commercial_documents FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY auth_write_comm_lines ON commercial_document_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY auth_write_je ON journal_entries FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY auth_write_jl ON journal_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
