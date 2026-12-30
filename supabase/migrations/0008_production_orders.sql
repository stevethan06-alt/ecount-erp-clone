-- Keep editable material requirements as immutable-at-approval snapshots.
CREATE TABLE public.production_order_lines (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  production_order_id UUID NOT NULL REFERENCES public.production_orders(id) ON DELETE CASCADE,
  line_no             INT NOT NULL,
  bom_line_id         UUID NOT NULL,
  material_item_id    UUID NOT NULL REFERENCES public.items(id),
  qty_per_output      NUMERIC(18, 4) NOT NULL CHECK (qty_per_output > 0),
  scrap_rate          NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (scrap_rate >= 0 AND scrap_rate <= 100),
  required_qty        NUMERIC(18, 4) NOT NULL CHECK (required_qty > 0),
  note                TEXT,
  UNIQUE (production_order_id, line_no),
  UNIQUE (production_order_id, bom_line_id)
);

CREATE INDEX idx_production_order_lines_order
  ON public.production_order_lines (production_order_id, line_no);

CREATE POLICY items_inventory_select
  ON public.items FOR SELECT TO authenticated
  USING (app_private.has_permission('inventory.view'));

CREATE POLICY warehouses_inventory_select
  ON public.warehouses FOR SELECT TO authenticated
  USING (app_private.has_permission('inventory.view'));

ALTER TABLE public.production_order_lines ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.production_order_lines TO authenticated;

CREATE POLICY production_order_lines_select
  ON public.production_order_lines FOR SELECT TO authenticated
  USING (
    app_private.has_permission('inventory.view')
    AND EXISTS (
      SELECT 1
      FROM public.production_orders po
      WHERE po.id = production_order_id
        AND po.branch_id = app_private.current_branch_id()
    )
  );

-- A draft may be physically removed; posted documents are only cancelled.
DROP TRIGGER IF EXISTS trg_prod_orders_no_delete ON public.production_orders;

CREATE OR REPLACE FUNCTION public.prevent_non_draft_production_order_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Chỉ lệnh sản xuất DRAFT mới được xóa; hãy hủy lệnh đã duyệt.';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_prod_orders_draft_delete_only
  BEFORE DELETE ON public.production_orders
  FOR EACH ROW EXECUTE FUNCTION public.prevent_non_draft_production_order_delete();

-- Restrict table writes to drafts. Status transitions are performed only by
-- the SECURITY DEFINER RPCs below, which also write the stock ledger.
DROP POLICY IF EXISTS production_orders_insert ON public.production_orders;
DROP POLICY IF EXISTS production_orders_update ON public.production_orders;
DROP POLICY IF EXISTS production_orders_delete ON public.production_orders;

CREATE POLICY production_orders_insert
  ON public.production_orders FOR INSERT TO authenticated
  WITH CHECK (
    app_private.has_permission('inventory.create')
    AND status = 'DRAFT'
    AND branch_id = app_private.current_branch_id()
  );

CREATE POLICY production_orders_update
  ON public.production_orders FOR UPDATE TO authenticated
  USING (
    app_private.has_permission('inventory.edit')
    AND status = 'DRAFT'
    AND branch_id = app_private.current_branch_id()
  )
  WITH CHECK (
    app_private.has_permission('inventory.edit')
    AND status = 'DRAFT'
    AND branch_id = app_private.current_branch_id()
  );

CREATE POLICY production_orders_delete
  ON public.production_orders FOR DELETE TO authenticated
  USING (
    app_private.has_permission('inventory.delete')
    AND status = 'DRAFT'
    AND branch_id = app_private.current_branch_id()
  );

CREATE OR REPLACE FUNCTION public.save_production_order(
  p_order_id UUID,
  p_order_no TEXT,
  p_bom_id UUID,
  p_finished_item_id UUID,
  p_source_warehouse_id UUID,
  p_target_warehouse_id UUID,
  p_planned_qty NUMERIC,
  p_order_date DATE,
  p_note TEXT,
  p_lines JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_branch_id UUID;
  v_order public.production_orders%ROWTYPE;
  v_bom public.boms%ROWTYPE;
  v_bom_line public.bom_lines%ROWTYPE;
  v_input RECORD;
  v_order_id UUID;
  v_line_count INT;
  v_saved_count INT := 0;
  v_permission TEXT;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;

  v_permission := CASE WHEN p_order_id IS NULL THEN 'inventory.create' ELSE 'inventory.edit' END;
  IF NOT app_private.has_permission(v_permission) THEN
    RAISE EXCEPTION 'Bạn không có quyền % để lưu lệnh sản xuất.', v_permission;
  END IF;

  v_branch_id := app_private.current_branch_id();
  IF v_branch_id IS NULL THEN
    RAISE EXCEPTION 'Tài khoản chưa được gán chi nhánh.';
  END IF;

  IF NULLIF(BTRIM(p_order_no), '') IS NULL OR p_planned_qty IS NULL OR p_planned_qty <= 0 OR p_order_date IS NULL THEN
    RAISE EXCEPTION 'Mã lệnh, số lượng kế hoạch và ngày kế hoạch là bắt buộc.';
  END IF;
  IF jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Lệnh sản xuất phải có ít nhất một dòng nguyên vật liệu.';
  END IF;

  SELECT * INTO v_bom
  FROM public.boms
  WHERE id = p_bom_id
    AND is_active = TRUE
    AND finished_item_id = p_finished_item_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOM phải đang ACTIVE và thuộc đúng thành phẩm đã chọn.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.items
    WHERE id = p_finished_item_id
      AND is_active = TRUE
      AND item_type = 'FINISHED'
  ) THEN
    RAISE EXCEPTION 'Thành phẩm không tồn tại hoặc không còn hoạt động.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.warehouses
    WHERE id = p_source_warehouse_id
      AND branch_id = v_branch_id
      AND is_active = TRUE
  ) OR NOT EXISTS (
    SELECT 1 FROM public.warehouses
    WHERE id = p_target_warehouse_id
      AND branch_id = v_branch_id
      AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Kho xuất và kho nhập phải đang hoạt động trong chi nhánh của bạn.';
  END IF;

  SELECT COUNT(*) INTO v_line_count
  FROM public.bom_lines
  WHERE bom_id = p_bom_id;
  IF v_line_count <> jsonb_array_length(p_lines) THEN
    RAISE EXCEPTION 'Danh sách NVL không khớp với BOM hiện tại; hãy bung lại định mức.';
  END IF;

  FOR v_input IN
    SELECT *
    FROM jsonb_to_recordset(p_lines) AS x(
      bom_line_id UUID,
      material_item_id UUID,
      qty_per_output NUMERIC,
      scrap_rate NUMERIC,
      required_qty NUMERIC,
      note TEXT
    )
  LOOP
    SELECT * INTO v_bom_line
    FROM public.bom_lines
    WHERE id = v_input.bom_line_id
      AND bom_id = p_bom_id;
    IF NOT FOUND
      OR v_bom_line.material_item_id <> v_input.material_item_id
      OR v_bom_line.qty_required <> v_input.qty_per_output
      OR v_bom_line.scrap_rate <> v_input.scrap_rate
      OR v_input.required_qty IS NULL
      OR v_input.required_qty <= 0 THEN
      RAISE EXCEPTION 'Dòng NVL không hợp lệ hoặc BOM đã thay đổi; hãy tải lại định mức.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.items
      WHERE id = v_input.material_item_id
        AND is_active = TRUE
        AND item_type IN ('RAW_MATERIAL', 'SEMI_FINISHED', 'GOODS')
    ) THEN
      RAISE EXCEPTION 'Nguyên vật liệu trong BOM không tồn tại hoặc không còn hoạt động.';
    END IF;
  END LOOP;

  IF p_order_id IS NULL THEN
    INSERT INTO public.production_orders (
      branch_id, order_no, bom_id, finished_item_id,
      source_warehouse_id, target_warehouse_id, planned_qty,
      order_date, status, note, created_by
    ) VALUES (
      v_branch_id, UPPER(BTRIM(p_order_no)), p_bom_id, p_finished_item_id,
      p_source_warehouse_id, p_target_warehouse_id, p_planned_qty,
      p_order_date, 'DRAFT', NULLIF(BTRIM(p_note), ''), (SELECT auth.uid())
    )
    RETURNING id INTO v_order_id;
  ELSE
    SELECT * INTO v_order
    FROM public.production_orders
    WHERE id = p_order_id
      AND branch_id = v_branch_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Không tìm thấy lệnh sản xuất trong chi nhánh của bạn.';
    END IF;
    IF v_order.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Chỉ lệnh DRAFT mới được sửa.';
    END IF;

    UPDATE public.production_orders
    SET order_no = UPPER(BTRIM(p_order_no)),
        bom_id = p_bom_id,
        finished_item_id = p_finished_item_id,
        source_warehouse_id = p_source_warehouse_id,
        target_warehouse_id = p_target_warehouse_id,
        planned_qty = p_planned_qty,
        order_date = p_order_date,
        note = NULLIF(BTRIM(p_note), '')
    WHERE id = p_order_id;
    v_order_id := p_order_id;

    DELETE FROM public.production_order_lines
    WHERE production_order_id = v_order_id;
  END IF;

  FOR v_input IN
    SELECT *
    FROM jsonb_to_recordset(p_lines) AS x(
      bom_line_id UUID,
      material_item_id UUID,
      qty_per_output NUMERIC,
      scrap_rate NUMERIC,
      required_qty NUMERIC,
      note TEXT
    )
  LOOP
    v_saved_count := v_saved_count + 1;
    INSERT INTO public.production_order_lines (
      production_order_id, line_no, bom_line_id, material_item_id,
      qty_per_output, scrap_rate, required_qty, note
    ) VALUES (
      v_order_id, v_saved_count, v_input.bom_line_id, v_input.material_item_id,
      v_input.qty_per_output, v_input.scrap_rate, v_input.required_qty,
      NULLIF(BTRIM(v_input.note), '')
    );
  END LOOP;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (
    v_branch_id, (SELECT auth.uid()),
    CASE WHEN p_order_id IS NULL THEN 'CREATE' ELSE 'UPDATE' END,
    'production_orders', v_order_id, UPPER(BTRIM(p_order_no))
  );

  RETURN v_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_production_order(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_order public.production_orders%ROWTYPE;
  v_line public.production_order_lines%ROWTYPE;
  v_issue_id UUID := gen_random_uuid();
  v_receipt_id UUID := gen_random_uuid();
  v_issue_line_id UUID;
  v_receipt_line_id UUID := gen_random_uuid();
  v_issue_no TEXT;
  v_receipt_no TEXT;
  v_line_count INT := 0;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('inventory.approve') THEN
    RAISE EXCEPTION 'Bạn không có quyền inventory.approve để duyệt lệnh sản xuất.';
  END IF;

  SELECT * INTO v_order
  FROM public.production_orders
  WHERE id = p_order_id
    AND branch_id = app_private.current_branch_id()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy lệnh sản xuất trong chi nhánh của bạn.';
  END IF;
  IF v_order.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Chỉ lệnh DRAFT mới được duyệt (hiện tại: %).', v_order.status;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.boms
    WHERE id = v_order.bom_id
      AND is_active = TRUE
      AND finished_item_id = v_order.finished_item_id
  ) THEN
    RAISE EXCEPTION 'BOM không còn ACTIVE hoặc không thuộc thành phẩm của lệnh.';
  END IF;

  SELECT COUNT(*) INTO v_line_count
  FROM public.production_order_lines
  WHERE production_order_id = p_order_id;
  IF v_line_count = 0 THEN
    RAISE EXCEPTION 'Lệnh sản xuất chưa có dòng nguyên vật liệu.';
  END IF;

  v_issue_no := 'PI' || REPLACE(v_issue_id::TEXT, '-', '');
  v_receipt_no := 'PR' || REPLACE(v_receipt_id::TEXT, '-', '');

  INSERT INTO public.inventory_documents (
    id, branch_id, doc_no, doc_type, doc_date, warehouse_id,
    status, reference_note, approved_by, approved_at, created_by
  ) VALUES
    (v_issue_id, v_order.branch_id, v_issue_no, 'PROD_ISSUE', v_order.order_date,
     v_order.source_warehouse_id, 'APPROVED', 'Lệnh sản xuất ' || v_order.order_no,
     (SELECT auth.uid()), v_now, (SELECT auth.uid())),
    (v_receipt_id, v_order.branch_id, v_receipt_no, 'PROD_RECEIPT', v_order.order_date,
     v_order.target_warehouse_id, 'APPROVED', 'Lệnh sản xuất ' || v_order.order_no,
     (SELECT auth.uid()), v_now, (SELECT auth.uid()));

  FOR v_line IN
    SELECT * FROM public.production_order_lines
    WHERE production_order_id = p_order_id
    ORDER BY line_no
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.items
      WHERE id = v_line.material_item_id
        AND is_active = TRUE
        AND item_type IN ('RAW_MATERIAL', 'SEMI_FINISHED', 'GOODS')
    ) THEN
      RAISE EXCEPTION 'NVL % không còn hoạt động; không thể duyệt lệnh.', v_line.material_item_id;
    END IF;

    v_issue_line_id := gen_random_uuid();
    INSERT INTO public.inventory_document_lines (
      id, document_id, line_no, item_id, qty, unit_cost, note
    ) VALUES (
      v_issue_line_id, v_issue_id, v_line.line_no, v_line.material_item_id,
      v_line.required_qty, 0, v_line.note
    );

    INSERT INTO public.stock_ledger (
      branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
      warehouse_id, item_id, qty_in, qty_out, unit_cost, amount, created_by
    ) VALUES (
      v_order.branch_id, v_order.order_date, v_issue_id, v_issue_line_id,
      v_issue_no, 'PROD_ISSUE', v_order.source_warehouse_id,
      v_line.material_item_id, 0, v_line.required_qty, 0, 0, (SELECT auth.uid())
    );
  END LOOP;

  INSERT INTO public.inventory_document_lines (
    id, document_id, line_no, item_id, qty, unit_cost, note
  ) VALUES (
    v_receipt_line_id, v_receipt_id, 1, v_order.finished_item_id,
    v_order.planned_qty, 0, 'Thành phẩm từ lệnh ' || v_order.order_no
  );

  INSERT INTO public.stock_ledger (
    branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
    warehouse_id, item_id, qty_in, qty_out, unit_cost, amount, created_by
  ) VALUES (
    v_order.branch_id, v_order.order_date, v_receipt_id, v_receipt_line_id,
    v_receipt_no, 'PROD_RECEIPT', v_order.target_warehouse_id,
    v_order.finished_item_id, v_order.planned_qty, 0, 0, 0, (SELECT auth.uid())
  );

  INSERT INTO public.document_links (
    branch_id, source_doc_type, source_doc_id, source_doc_no,
    target_doc_type, target_doc_id, target_doc_no, link_type, note, created_by
  ) VALUES
    (v_order.branch_id, 'PRODUCTION_ORDER', p_order_id, v_order.order_no,
     'PROD_ISSUE', v_issue_id, v_issue_no, 'POSTED_AS', 'Xuất nguyên vật liệu',
     (SELECT auth.uid())),
    (v_order.branch_id, 'PRODUCTION_ORDER', p_order_id, v_order.order_no,
     'PROD_RECEIPT', v_receipt_id, v_receipt_no, 'POSTED_AS', 'Nhập thành phẩm',
     (SELECT auth.uid()));

  UPDATE public.production_orders
  SET status = 'APPROVED',
      completed_qty = planned_qty
  WHERE id = p_order_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (v_order.branch_id, (SELECT auth.uid()), 'APPROVE', 'production_orders', p_order_id, v_order.order_no);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_production_order(
  p_order_id UUID,
  p_reason TEXT DEFAULT 'Hủy lệnh sản xuất'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_order public.production_orders%ROWTYPE;
  v_document RECORD;
  v_entry public.stock_ledger%ROWTYPE;
  v_doc_count INT := 0;
  v_issue_count INT := 0;
  v_receipt_count INT := 0;
  v_entry_count INT;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('inventory.delete') THEN
    RAISE EXCEPTION 'Bạn không có quyền inventory.delete để hủy lệnh sản xuất.';
  END IF;

  SELECT * INTO v_order
  FROM public.production_orders
  WHERE id = p_order_id
    AND branch_id = app_private.current_branch_id()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy lệnh sản xuất trong chi nhánh của bạn.';
  END IF;
  IF v_order.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Chỉ lệnh APPROVED mới được hủy.';
  END IF;

  FOR v_document IN
    SELECT d.*
    FROM public.document_links dl
    JOIN public.inventory_documents d ON d.id = dl.target_doc_id
    WHERE dl.source_doc_type = 'PRODUCTION_ORDER'
      AND dl.source_doc_id = p_order_id
      AND dl.link_type = 'POSTED_AS'
      AND dl.target_doc_type IN ('PROD_ISSUE', 'PROD_RECEIPT')
      AND dl.target_doc_type = d.doc_type
      AND d.branch_id = v_order.branch_id
    ORDER BY d.doc_type
    FOR UPDATE OF d
  LOOP
    v_doc_count := v_doc_count + 1;
    IF v_document.doc_type = 'PROD_ISSUE' THEN
      v_issue_count := v_issue_count + 1;
    ELSE
      v_receipt_count := v_receipt_count + 1;
    END IF;
    IF v_document.status <> 'APPROVED' THEN
      RAISE EXCEPTION 'Chứng từ kho % không còn APPROVED; không thể hủy lệnh an toàn.', v_document.doc_no;
    END IF;

    v_entry_count := 0;
    FOR v_entry IN
      SELECT * FROM public.stock_ledger
      WHERE document_id = v_document.id
        AND is_reversal = FALSE
      ORDER BY id
    LOOP
      v_entry_count := v_entry_count + 1;
      INSERT INTO public.stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, lot_no, qty_in, qty_out, unit_cost, amount,
        is_reversal, reversal_of_doc_id, created_by
      ) VALUES (
        v_entry.branch_id, CURRENT_DATE, v_entry.document_id, v_entry.document_line_id,
        LEFT(v_entry.doc_no, 37) || '-REV', v_entry.doc_type, v_entry.warehouse_id,
        v_entry.item_id, v_entry.lot_no, v_entry.qty_out, v_entry.qty_in,
        v_entry.unit_cost, v_entry.amount, TRUE, v_entry.document_id, (SELECT auth.uid())
      );
    END LOOP;
    IF v_entry_count = 0 THEN
      RAISE EXCEPTION 'Chứng từ kho % không có bút toán gốc để đảo.', v_document.doc_no;
    END IF;

    UPDATE public.inventory_documents
    SET status = 'CANCELLED',
        cancelled_by = (SELECT auth.uid()),
        cancelled_at = NOW(),
        reference_note = COALESCE(reference_note, '') || ' [CANCELLED: ' || COALESCE(NULLIF(BTRIM(p_reason), ''), 'Hủy lệnh sản xuất') || ']'
    WHERE id = v_document.id;
  END LOOP;

  IF v_doc_count <> 2 OR v_issue_count <> 1 OR v_receipt_count <> 1 THEN
    RAISE EXCEPTION 'Không tìm thấy đủ chứng từ xuất NVL và nhập thành phẩm để đảo sổ.';
  END IF;

  UPDATE public.production_orders
  SET status = 'CANCELLED'
  WHERE id = p_order_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data)
  VALUES (
    v_order.branch_id, (SELECT auth.uid()), 'CANCEL', 'production_orders',
    p_order_id, v_order.order_no,
    jsonb_build_object('reason', COALESCE(NULLIF(BTRIM(p_reason), ''), 'Hủy lệnh sản xuất'))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_production_order(UUID, TEXT, UUID, UUID, UUID, UUID, NUMERIC, DATE, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_production_order(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_production_order(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_production_order(UUID, TEXT, UUID, UUID, UUID, UUID, NUMERIC, DATE, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_production_order(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_production_order(UUID, TEXT) TO authenticated;
