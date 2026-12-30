-- Trade users need to read reference data used by commercial documents.
CREATE POLICY items_trade_select
  ON public.items FOR SELECT TO authenticated
  USING (app_private.has_permission('trade.view'));

CREATE POLICY partners_trade_select
  ON public.partners FOR SELECT TO authenticated
  USING (app_private.has_permission('trade.view'));

CREATE POLICY warehouses_trade_select
  ON public.warehouses FOR SELECT TO authenticated
  USING (app_private.has_permission('trade.view'));

-- Only the RPCs below may create/edit lines or transition document status.
DROP POLICY IF EXISTS commercial_documents_insert ON public.commercial_documents;
DROP POLICY IF EXISTS commercial_documents_update ON public.commercial_documents;
DROP POLICY IF EXISTS commercial_documents_delete ON public.commercial_documents;
DROP POLICY IF EXISTS document_links_insert ON public.document_links;
DROP POLICY IF EXISTS commercial_document_lines_insert ON public.commercial_document_lines;
DROP POLICY IF EXISTS commercial_document_lines_update ON public.commercial_document_lines;
DROP POLICY IF EXISTS commercial_document_lines_delete ON public.commercial_document_lines;

CREATE OR REPLACE FUNCTION public.save_commercial_document(
  p_document_id UUID,
  p_doc_no TEXT,
  p_flow TEXT,
  p_doc_type TEXT,
  p_doc_date DATE,
  p_due_date DATE,
  p_partner_id UUID,
  p_warehouse_id UUID,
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
  v_doc public.commercial_documents%ROWTYPE;
  v_input RECORD;
  v_document_id UUID;
  v_line_no INT := 0;
  v_gross NUMERIC(18, 2);
  v_discount NUMERIC(18, 2);
  v_tax NUMERIC(18, 2);
  v_total NUMERIC(18, 2);
  v_subtotal_sum NUMERIC(18, 2) := 0;
  v_discount_sum NUMERIC(18, 2) := 0;
  v_tax_sum NUMERIC(18, 2) := 0;
  v_total_sum NUMERIC(18, 2) := 0;
  v_partner_type TEXT;
  v_required_flow TEXT;
  v_permission TEXT;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;

  v_permission := CASE WHEN p_document_id IS NULL THEN 'trade.create' ELSE 'trade.edit' END;
  IF NOT app_private.has_permission(v_permission) THEN
    RAISE EXCEPTION 'Bạn không có quyền % để lưu chứng từ thương mại.', v_permission;
  END IF;

  v_branch_id := app_private.current_branch_id();
  IF v_branch_id IS NULL THEN
    RAISE EXCEPTION 'Tài khoản chưa được gán chi nhánh.';
  END IF;
  IF NULLIF(BTRIM(p_doc_no), '') IS NULL OR p_doc_date IS NULL THEN
    RAISE EXCEPTION 'Số chứng từ và ngày chứng từ là bắt buộc.';
  END IF;
  IF jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Chứng từ phải có ít nhất một dòng hàng hóa.';
  END IF;

  v_required_flow := CASE
    WHEN p_doc_type IN ('SO', 'DELIVERY', 'SALES_INVOICE', 'SALES_RETURN') THEN 'SALES'
    WHEN p_doc_type IN ('PO', 'RECEIPT', 'PURCHASE_INVOICE', 'PURCHASE_RETURN') THEN 'PURCHASE'
    ELSE p_flow
  END;
  IF p_doc_type IS NULL OR p_flow IS NULL OR p_doc_type NOT IN (
    'QUOTATION', 'SO', 'PO', 'DELIVERY', 'RECEIPT',
    'SALES_INVOICE', 'PURCHASE_INVOICE', 'SALES_RETURN', 'PURCHASE_RETURN'
  ) OR p_flow NOT IN ('SALES', 'PURCHASE') OR p_flow <> v_required_flow THEN
    RAISE EXCEPTION 'Loại chứng từ không hợp lệ với luồng mua/bán đã chọn.';
  END IF;

  SELECT partner_type INTO v_partner_type
  FROM public.partners
  WHERE id = p_partner_id
    AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Đối tác không tồn tại hoặc không còn hoạt động.';
  END IF;
  IF p_flow = 'SALES' AND v_partner_type NOT IN ('CUSTOMER', 'BOTH') THEN
    RAISE EXCEPTION 'Luồng bán hàng cần đối tác thuộc nhóm khách hàng.';
  ELSIF p_flow = 'PURCHASE' AND v_partner_type NOT IN ('SUPPLIER', 'BOTH') THEN
    RAISE EXCEPTION 'Luồng mua hàng cần đối tác thuộc nhóm nhà cung cấp.';
  END IF;

  IF p_doc_type IN ('DELIVERY', 'RECEIPT', 'SALES_RETURN', 'PURCHASE_RETURN')
    AND p_warehouse_id IS NULL THEN
    RAISE EXCEPTION 'Chứng từ giao/nhận/trả hàng cần chọn kho.';
  END IF;
  IF p_warehouse_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.warehouses
    WHERE id = p_warehouse_id
      AND branch_id = v_branch_id
      AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Kho không tồn tại, không hoạt động hoặc không thuộc chi nhánh của bạn.';
  END IF;

  IF p_document_id IS NULL THEN
    INSERT INTO public.commercial_documents (
      branch_id, doc_no, flow, doc_type, doc_date, due_date, partner_id,
      warehouse_id, note, status, created_by
    ) VALUES (
      v_branch_id, UPPER(BTRIM(p_doc_no)), p_flow, p_doc_type, p_doc_date, p_due_date,
      p_partner_id, p_warehouse_id, NULLIF(BTRIM(p_note), ''), 'DRAFT',
      (SELECT auth.uid())
    )
    RETURNING id INTO v_document_id;
  ELSE
    SELECT * INTO v_doc
    FROM public.commercial_documents
    WHERE id = p_document_id
      AND branch_id = v_branch_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Không tìm thấy chứng từ trong chi nhánh của bạn.';
    END IF;
    IF v_doc.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Chỉ chứng từ DRAFT mới được sửa.';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.document_links dl
      WHERE dl.target_doc_id = p_document_id
        AND dl.link_type = 'CONVERTED_TO'
        AND (dl.target_doc_type <> p_doc_type OR v_doc.flow <> p_flow)
    ) THEN
      RAISE EXCEPTION 'Không thể đổi loại hoặc luồng của chứng từ đã kế thừa.';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM (
        SELECT requested.item_id, SUM(requested.qty) AS requested_qty
        FROM jsonb_to_recordset(p_lines) AS requested(item_id UUID, qty NUMERIC)
        GROUP BY requested.item_id
      ) requested
      LEFT JOIN (
        SELECT source_line.item_id, SUM(source_line.qty) AS source_qty
        FROM public.document_links dl
        JOIN public.commercial_document_lines source_line
          ON source_line.document_id = dl.source_doc_id
        WHERE dl.target_doc_id = p_document_id
          AND dl.link_type = 'CONVERTED_TO'
        GROUP BY source_line.item_id
      ) source_qty USING (item_id)
      WHERE requested.requested_qty > COALESCE(source_qty.source_qty, 0)
    ) THEN
      RAISE EXCEPTION 'Số lượng kế thừa không được vượt quá số lượng còn trên chứng từ nguồn.';
    END IF;

    UPDATE public.commercial_documents
    SET doc_no = UPPER(BTRIM(p_doc_no)),
        flow = p_flow,
        doc_type = p_doc_type,
        doc_date = p_doc_date,
        due_date = p_due_date,
        partner_id = p_partner_id,
        warehouse_id = p_warehouse_id,
        note = NULLIF(BTRIM(p_note), '')
    WHERE id = p_document_id;
    v_document_id := p_document_id;
    DELETE FROM public.commercial_document_lines
    WHERE document_id = v_document_id;
  END IF;

  FOR v_input IN
    SELECT *
    FROM jsonb_to_recordset(p_lines) AS x(
      item_id UUID,
      description TEXT,
      qty NUMERIC,
      unit_price NUMERIC,
      discount_rate NUMERIC,
      vat_rate NUMERIC
    )
  LOOP
    IF v_input.qty IS NULL OR v_input.qty <= 0
      OR v_input.unit_price IS NULL OR v_input.unit_price < 0
      OR v_input.discount_rate IS NULL OR v_input.discount_rate < 0 OR v_input.discount_rate > 100
      OR v_input.vat_rate IS NULL OR v_input.vat_rate < 0 OR v_input.vat_rate > 100
      OR NOT EXISTS (
        SELECT 1 FROM public.items
        WHERE id = v_input.item_id
          AND is_active = TRUE
      ) THEN
      RAISE EXCEPTION 'Dòng hàng không hợp lệ: cần mã hàng đang hoạt động, số lượng > 0, đơn giá >= 0 và thuế/chiết khấu từ 0 đến 100%%.';
    END IF;

    v_line_no := v_line_no + 1;
    v_gross := ROUND(v_input.qty * v_input.unit_price, 2);
    v_discount := ROUND(v_gross * v_input.discount_rate / 100, 2);
    v_tax := ROUND((v_gross - v_discount) * v_input.vat_rate / 100, 2);
    v_total := v_gross - v_discount + v_tax;

    INSERT INTO public.commercial_document_lines (
      document_id, line_no, item_id, description, qty, unit_price,
      discount_rate, vat_rate, line_subtotal, line_tax, line_total
    ) VALUES (
      v_document_id, v_line_no, v_input.item_id,
      NULLIF(BTRIM(v_input.description), ''), v_input.qty, v_input.unit_price,
      v_input.discount_rate, v_input.vat_rate, v_gross, v_tax, v_total
    );

    v_subtotal_sum := v_subtotal_sum + v_gross;
    v_discount_sum := v_discount_sum + v_discount;
    v_tax_sum := v_tax_sum + v_tax;
    v_total_sum := v_total_sum + v_total;
  END LOOP;

  IF v_line_no = 0 THEN
    RAISE EXCEPTION 'Chứng từ phải có ít nhất một dòng hàng hóa hợp lệ.';
  END IF;

  UPDATE public.commercial_documents
  SET subtotal_amount = v_subtotal_sum,
      discount_amount = v_discount_sum,
      tax_amount = v_tax_sum,
      total_amount = v_total_sum
  WHERE id = v_document_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (
    v_branch_id, (SELECT auth.uid()),
    CASE WHEN p_document_id IS NULL THEN 'CREATE' ELSE 'UPDATE' END,
    'commercial_documents', v_document_id, UPPER(BTRIM(p_doc_no))
  );

  RETURN v_document_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_next_commercial_document(p_source_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_source public.commercial_documents%ROWTYPE;
  v_target_type TEXT;
  v_target_id UUID := gen_random_uuid();
  v_target_no TEXT;
  v_prefix TEXT;
  v_line_count INT;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('trade.create') THEN
    RAISE EXCEPTION 'Bạn không có quyền trade.create để kế thừa chứng từ.';
  END IF;

  SELECT * INTO v_source
  FROM public.commercial_documents
  WHERE id = p_source_id
    AND branch_id = app_private.current_branch_id()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy chứng từ nguồn trong chi nhánh của bạn.';
  END IF;
  IF v_source.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Chỉ chứng từ APPROVED mới được kế thừa.';
  END IF;

  v_target_type := CASE v_source.doc_type
    WHEN 'QUOTATION' THEN CASE v_source.flow WHEN 'SALES' THEN 'SO' ELSE 'PO' END
    WHEN 'SO' THEN 'DELIVERY'
    WHEN 'PO' THEN 'RECEIPT'
    WHEN 'DELIVERY' THEN 'SALES_INVOICE'
    WHEN 'RECEIPT' THEN 'PURCHASE_INVOICE'
    WHEN 'SALES_INVOICE' THEN 'SALES_RETURN'
    WHEN 'PURCHASE_INVOICE' THEN 'PURCHASE_RETURN'
    ELSE NULL
  END;
  IF v_target_type IS NULL THEN
    RAISE EXCEPTION 'Chứng từ % không có bước kế thừa tiếp theo.', v_source.doc_type;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.document_links dl
    JOIN public.commercial_documents child ON child.id = dl.target_doc_id
    WHERE dl.source_doc_type = v_source.doc_type
      AND dl.source_doc_id = p_source_id
      AND dl.target_doc_type = v_target_type
      AND dl.link_type = 'CONVERTED_TO'
      AND child.status <> 'CANCELLED'
  ) THEN
    RAISE EXCEPTION 'Đã có chứng từ kế thừa chưa hủy; không thể tạo trùng bước tiếp theo.';
  END IF;

  SELECT COUNT(*) INTO v_line_count
  FROM public.commercial_document_lines
  WHERE document_id = p_source_id;
  IF v_line_count = 0 THEN
    RAISE EXCEPTION 'Chứng từ nguồn không có dòng hàng để kế thừa.';
  END IF;

  v_prefix := CASE v_target_type
    WHEN 'SO' THEN 'SO'
    WHEN 'PO' THEN 'PO'
    WHEN 'DELIVERY' THEN 'GH'
    WHEN 'RECEIPT' THEN 'NH'
    WHEN 'SALES_INVOICE' THEN 'HD'
    WHEN 'PURCHASE_INVOICE' THEN 'MH'
    WHEN 'SALES_RETURN' THEN 'TH'
    WHEN 'PURCHASE_RETURN' THEN 'TN'
  END;
  v_target_no := v_prefix || '-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' ||
    UPPER(LEFT(REPLACE(v_target_id::TEXT, '-', ''), 8));

  INSERT INTO public.commercial_documents (
    id, branch_id, doc_no, flow, doc_type, doc_date, due_date, partner_id,
    warehouse_id, currency, exchange_rate, status, note, created_by
  ) VALUES (
    v_target_id, v_source.branch_id, v_target_no, v_source.flow, v_target_type,
    CURRENT_DATE, v_source.due_date, v_source.partner_id, v_source.warehouse_id,
    v_source.currency, v_source.exchange_rate, 'DRAFT',
    'Kế thừa từ ' || v_source.doc_no, (SELECT auth.uid())
  );

  INSERT INTO public.commercial_document_lines (
    document_id, line_no, item_id, description, qty, unit_price,
    discount_rate, vat_rate, line_subtotal, line_tax, line_total
  )
  SELECT
    v_target_id, line_no, item_id, description, qty, unit_price,
    discount_rate, vat_rate, line_subtotal, line_tax, line_total
  FROM public.commercial_document_lines
  WHERE document_id = p_source_id
  ORDER BY line_no;

  UPDATE public.commercial_documents
  SET subtotal_amount = v_source.subtotal_amount,
      tax_amount = v_source.tax_amount,
      discount_amount = v_source.discount_amount,
      total_amount = v_source.total_amount
  WHERE id = v_target_id;

  INSERT INTO public.document_links (
    branch_id, source_doc_type, source_doc_id, source_doc_no,
    target_doc_type, target_doc_id, target_doc_no, link_type, note, created_by
  ) VALUES (
    v_source.branch_id, v_source.doc_type, p_source_id, v_source.doc_no,
    v_target_type, v_target_id, v_target_no, 'CONVERTED_TO',
    'Kế thừa chứng từ; có thể điều chỉnh số lượng/giá khi còn DRAFT.',
    (SELECT auth.uid())
  );

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data)
  VALUES (
    v_source.branch_id, (SELECT auth.uid()), 'CREATE',
    'commercial_documents', v_target_id, v_target_no,
    jsonb_build_object('source_doc_id', p_source_id, 'source_doc_no', v_source.doc_no)
  );

  RETURN v_target_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_commercial_document(p_document_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_doc public.commercial_documents%ROWTYPE;
  v_line public.commercial_document_lines%ROWTYPE;
  v_inventory_id UUID := gen_random_uuid();
  v_inventory_line_id UUID;
  v_inventory_no TEXT;
  v_inventory_type TEXT;
  v_qty_in NUMERIC(18, 4);
  v_qty_out NUMERIC(18, 4);
  v_line_count INT := 0;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('trade.approve') THEN
    RAISE EXCEPTION 'Bạn không có quyền trade.approve để duyệt chứng từ.';
  END IF;

  SELECT * INTO v_doc
  FROM public.commercial_documents
  WHERE id = p_document_id
    AND branch_id = app_private.current_branch_id()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy chứng từ trong chi nhánh của bạn.';
  END IF;
  IF v_doc.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Chỉ chứng từ DRAFT mới được duyệt (hiện tại: %).', v_doc.status;
  END IF;

  SELECT COUNT(*) INTO v_line_count
  FROM public.commercial_document_lines
  WHERE document_id = p_document_id;
  IF v_line_count = 0 THEN
    RAISE EXCEPTION 'Chứng từ chưa có dòng hàng hóa.';
  END IF;

  IF v_doc.doc_type IN ('DELIVERY', 'PURCHASE_RETURN') THEN
    v_inventory_type := 'OUT';
  ELSIF v_doc.doc_type IN ('RECEIPT', 'SALES_RETURN') THEN
    v_inventory_type := 'IN';
  END IF;

  IF v_inventory_type IS NOT NULL THEN
    IF v_doc.warehouse_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.warehouses
      WHERE id = v_doc.warehouse_id
        AND branch_id = v_doc.branch_id
        AND is_active = TRUE
    ) THEN
      RAISE EXCEPTION 'Chứng từ giao/nhận/trả cần kho đang hoạt động trong chi nhánh.';
    END IF;

    v_inventory_no := 'CI-' || UPPER(LEFT(REPLACE(v_inventory_id::TEXT, '-', ''), 16));
    INSERT INTO public.inventory_documents (
      id, branch_id, doc_no, doc_type, doc_date, warehouse_id, partner_id,
      status, reference_note, approved_by, approved_at, created_by
    ) VALUES (
      v_inventory_id, v_doc.branch_id, v_inventory_no, v_inventory_type,
      v_doc.doc_date, v_doc.warehouse_id, v_doc.partner_id, 'APPROVED',
      'Chứng từ thương mại ' || v_doc.doc_no,
      (SELECT auth.uid()), v_now, (SELECT auth.uid())
    );

    FOR v_line IN
      SELECT * FROM public.commercial_document_lines
      WHERE document_id = p_document_id
      ORDER BY line_no
    LOOP
      v_inventory_line_id := gen_random_uuid();
      INSERT INTO public.inventory_document_lines (
        id, document_id, line_no, item_id, qty, unit_cost, note
      ) VALUES (
        v_inventory_line_id, v_inventory_id, v_line.line_no, v_line.item_id,
        v_line.qty, 0, 'Từ chứng từ ' || v_doc.doc_no
      );

      v_qty_in := CASE WHEN v_inventory_type = 'IN' THEN v_line.qty ELSE 0 END;
      v_qty_out := CASE WHEN v_inventory_type = 'OUT' THEN v_line.qty ELSE 0 END;
      INSERT INTO public.stock_ledger (
        branch_id, txn_date, document_id, document_line_id, doc_no, doc_type,
        warehouse_id, item_id, qty_in, qty_out, unit_cost, amount, created_by
      ) VALUES (
        v_doc.branch_id, v_doc.doc_date, v_inventory_id, v_inventory_line_id,
        v_inventory_no, v_inventory_type, v_doc.warehouse_id, v_line.item_id,
        v_qty_in, v_qty_out, 0, 0, (SELECT auth.uid())
      );
    END LOOP;

    INSERT INTO public.document_links (
      branch_id, source_doc_type, source_doc_id, source_doc_no,
      target_doc_type, target_doc_id, target_doc_no, link_type, note, created_by
    ) VALUES (
      v_doc.branch_id, v_doc.doc_type, v_doc.id, v_doc.doc_no,
      'INVENTORY_DOCUMENT', v_inventory_id, v_inventory_no, 'POSTED_AS',
      'Bút toán kho được ghi cùng giao dịch duyệt chứng từ.',
      (SELECT auth.uid())
    );
  END IF;

  UPDATE public.commercial_documents
  SET status = 'APPROVED',
      approved_by = (SELECT auth.uid()),
      approved_at = v_now
  WHERE id = p_document_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (
    v_doc.branch_id, (SELECT auth.uid()), 'APPROVE',
    'commercial_documents', p_document_id, v_doc.doc_no
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_commercial_document(
  p_document_id UUID,
  p_reason TEXT DEFAULT 'Hủy chứng từ thương mại'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_doc public.commercial_documents%ROWTYPE;
  v_inventory RECORD;
  v_entry public.stock_ledger%ROWTYPE;
  v_doc_count INT := 0;
  v_entry_count INT;
  v_reason TEXT := COALESCE(NULLIF(BTRIM(p_reason), ''), 'Hủy chứng từ thương mại');
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('trade.delete') THEN
    RAISE EXCEPTION 'Bạn không có quyền trade.delete để hủy chứng từ.';
  END IF;

  SELECT * INTO v_doc
  FROM public.commercial_documents
  WHERE id = p_document_id
    AND branch_id = app_private.current_branch_id()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy chứng từ trong chi nhánh của bạn.';
  END IF;
  IF v_doc.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Chứng từ % đã bị hủy trước đó.', v_doc.doc_no;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.document_links dl
    JOIN public.commercial_documents child ON child.id = dl.target_doc_id
    WHERE dl.source_doc_type = v_doc.doc_type
      AND dl.source_doc_id = p_document_id
      AND dl.link_type = 'CONVERTED_TO'
      AND child.status <> 'CANCELLED'
  ) THEN
    RAISE EXCEPTION 'Hãy hủy các chứng từ kế thừa còn hiệu lực trước khi hủy chứng từ nguồn.';
  END IF;

  IF v_doc.status = 'APPROVED' THEN
    FOR v_inventory IN
      SELECT d.*
      FROM public.document_links dl
      JOIN public.inventory_documents d ON d.id = dl.target_doc_id
      WHERE dl.source_doc_type = v_doc.doc_type
        AND dl.source_doc_id = p_document_id
        AND dl.target_doc_type = 'INVENTORY_DOCUMENT'
        AND dl.link_type = 'POSTED_AS'
        AND d.branch_id = v_doc.branch_id
      FOR UPDATE OF d
    LOOP
      v_doc_count := v_doc_count + 1;
      IF v_inventory.status <> 'APPROVED' THEN
        RAISE EXCEPTION 'Chứng từ kho % không còn APPROVED; không thể hủy an toàn.', v_inventory.doc_no;
      END IF;

      v_entry_count := 0;
      FOR v_entry IN
        SELECT * FROM public.stock_ledger
        WHERE document_id = v_inventory.id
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
          LEFT(v_entry.doc_no, 36) || '-REV', v_entry.doc_type,
          v_entry.warehouse_id, v_entry.item_id, v_entry.lot_no,
          v_entry.qty_out, v_entry.qty_in, v_entry.unit_cost, v_entry.amount,
          TRUE, v_entry.document_id, (SELECT auth.uid())
        );
      END LOOP;
      IF v_entry_count = 0 THEN
        RAISE EXCEPTION 'Chứng từ kho % không có bút toán gốc để đảo.', v_inventory.doc_no;
      END IF;

      UPDATE public.inventory_documents
      SET status = 'CANCELLED',
          cancelled_by = (SELECT auth.uid()),
          cancelled_at = NOW(),
          reference_note = COALESCE(reference_note, '') || ' [CANCELLED: ' || v_reason || ']'
      WHERE id = v_inventory.id;
    END LOOP;

    IF v_doc.doc_type IN ('DELIVERY', 'RECEIPT', 'SALES_RETURN', 'PURCHASE_RETURN')
      AND v_doc_count <> 1 THEN
      RAISE EXCEPTION 'Không tìm thấy đúng một chứng từ kho đã ghi sổ để đảo.';
    END IF;
  END IF;

  UPDATE public.commercial_documents
  SET status = 'CANCELLED',
      cancelled_by = (SELECT auth.uid()),
      cancelled_at = NOW()
  WHERE id = p_document_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data)
  VALUES (
    v_doc.branch_id, (SELECT auth.uid()), 'CANCEL',
    'commercial_documents', p_document_id, v_doc.doc_no,
    jsonb_build_object('reason', v_reason)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_commercial_document(UUID, TEXT, TEXT, TEXT, DATE, DATE, UUID, UUID, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_next_commercial_document(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_commercial_document(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_commercial_document(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_commercial_document(UUID, TEXT, TEXT, TEXT, DATE, DATE, UUID, UUID, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_next_commercial_document(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_commercial_document(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_commercial_document(UUID, TEXT) TO authenticated;
