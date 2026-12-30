-- Accounting users need reference data for journals and dynamic reports.
CREATE POLICY chart_of_accounts_accounting_select
  ON public.chart_of_accounts FOR SELECT TO authenticated
  USING (app_private.has_permission('accounting.view'));

CREATE POLICY bank_accounts_accounting_select
  ON public.bank_accounts FOR SELECT TO authenticated
  USING (app_private.has_permission('accounting.view'));

CREATE POLICY partners_accounting_select
  ON public.partners FOR SELECT TO authenticated
  USING (app_private.has_permission('accounting.view'));

-- Journal headers and lines are written only by the transaction RPCs.
DROP POLICY IF EXISTS auth_read_journal_entries ON public.journal_entries;
DROP POLICY IF EXISTS auth_read_journal_lines ON public.journal_lines;
DROP POLICY IF EXISTS auth_write_je ON public.journal_entries;
DROP POLICY IF EXISTS auth_write_jl ON public.journal_lines;
DROP POLICY IF EXISTS journal_entries_select ON public.journal_entries;
DROP POLICY IF EXISTS journal_lines_select ON public.journal_lines;
DROP POLICY IF EXISTS journal_entries_insert ON public.journal_entries;
DROP POLICY IF EXISTS journal_entries_update ON public.journal_entries;
DROP POLICY IF EXISTS journal_entries_delete ON public.journal_entries;
DROP POLICY IF EXISTS journal_lines_insert ON public.journal_lines;
DROP POLICY IF EXISTS journal_lines_update ON public.journal_lines;
DROP POLICY IF EXISTS journal_lines_delete ON public.journal_lines;

DROP POLICY IF EXISTS auth_read_chart_of_accounts ON public.chart_of_accounts;
DROP POLICY IF EXISTS auth_read_bank_accounts ON public.bank_accounts;
DROP POLICY IF EXISTS auth_read_partners ON public.partners;

CREATE POLICY journal_entries_accounting_branch_select
  ON public.journal_entries FOR SELECT TO authenticated
  USING (
    app_private.has_permission('accounting.view')
    AND branch_id = app_private.current_branch_id()
  );

CREATE POLICY journal_lines_accounting_branch_select
  ON public.journal_lines FOR SELECT TO authenticated
  USING (
    app_private.has_permission('accounting.view')
    AND EXISTS (
      SELECT 1
      FROM public.journal_entries je
      WHERE je.id = journal_lines.entry_id
        AND je.branch_id = app_private.current_branch_id()
    )
  );

CREATE OR REPLACE FUNCTION public.save_journal_entry(
  p_entry_id UUID,
  p_entry_no TEXT,
  p_entry_date DATE,
  p_entry_type TEXT,
  p_description TEXT,
  p_lines JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_branch_id UUID;
  v_entry public.journal_entries%ROWTYPE;
  v_line RECORD;
  v_account public.chart_of_accounts%ROWTYPE;
  v_bank public.bank_accounts%ROWTYPE;
  v_entry_id UUID;
  v_line_no INT := 0;
  v_debit_total NUMERIC(18, 2) := 0;
  v_credit_total NUMERIC(18, 2) := 0;
  v_has_bank_line BOOLEAN := FALSE;
  v_permission TEXT;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;

  v_permission := CASE WHEN p_entry_id IS NULL THEN 'accounting.create' ELSE 'accounting.edit' END;
  IF NOT app_private.has_permission(v_permission) THEN
    RAISE EXCEPTION 'Bạn không có quyền % để lưu bút toán.', v_permission;
  END IF;

  v_branch_id := app_private.current_branch_id();
  IF v_branch_id IS NULL THEN
    RAISE EXCEPTION 'Tài khoản chưa được gán chi nhánh.';
  END IF;
  IF NULLIF(BTRIM(p_entry_no), '') IS NULL
    OR p_entry_date IS NULL
    OR NULLIF(BTRIM(p_description), '') IS NULL THEN
    RAISE EXCEPTION 'Số bút toán, ngày hạch toán và diễn giải là bắt buộc.';
  END IF;
  IF p_entry_type NOT IN (
    'GENERAL', 'RECEIPT', 'PAYMENT', 'BANK_IN', 'BANK_OUT',
    'SALES', 'PURCHASE', 'COGS', 'PAYROLL', 'DEPRECIATION', 'REVERSAL'
  ) THEN
    RAISE EXCEPTION 'Loại bút toán không hợp lệ.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Dữ liệu dòng bút toán phải là một danh sách.';
  END IF;
  IF jsonb_array_length(p_lines) < 2 THEN
    RAISE EXCEPTION 'Bút toán cần ít nhất hai dòng Nợ/Có.';
  END IF;

  IF p_entry_id IS NOT NULL THEN
    SELECT * INTO v_entry
    FROM public.journal_entries
    WHERE id = p_entry_id
      AND branch_id = v_branch_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Không tìm thấy bút toán trong chi nhánh của bạn.';
    END IF;
    IF v_entry.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Chỉ bút toán DRAFT mới được sửa.';
    END IF;
  END IF;

  FOR v_line IN
    SELECT *
    FROM jsonb_to_recordset(p_lines) AS x(
      account_code TEXT,
      partner_id UUID,
      bank_account_id UUID,
      debit NUMERIC,
      credit NUMERIC,
      description TEXT
    )
  LOOP
    IF NULLIF(BTRIM(v_line.account_code), '') IS NULL
      OR v_line.debit IS NULL
      OR v_line.credit IS NULL
      OR v_line.debit < 0
      OR v_line.credit < 0
      OR v_line.debit <> ROUND(v_line.debit, 2)
      OR v_line.credit <> ROUND(v_line.credit, 2)
      OR NOT ((v_line.debit > 0 AND v_line.credit = 0)
        OR (v_line.credit > 0 AND v_line.debit = 0)) THEN
      RAISE EXCEPTION 'Mỗi dòng phải chọn tài khoản và chỉ nhập một bên Nợ hoặc Có lớn hơn 0.';
    END IF;

    SELECT * INTO v_account
    FROM public.chart_of_accounts
    WHERE code = v_line.account_code
      AND is_active = TRUE
      AND is_detail = TRUE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Tài khoản % không tồn tại, không hoạt động hoặc không phải tài khoản chi tiết.', v_line.account_code;
    END IF;

    IF v_account.track_partner AND v_line.partner_id IS NULL THEN
      RAISE EXCEPTION 'Tài khoản % bắt buộc theo dõi đối tượng công nợ.', v_account.code;
    END IF;
    IF v_line.partner_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.partners
      WHERE id = v_line.partner_id
        AND is_active = TRUE
    ) THEN
      RAISE EXCEPTION 'Đối tượng công nợ không tồn tại hoặc không còn hoạt động.';
    END IF;

    IF v_line.bank_account_id IS NOT NULL THEN
      SELECT * INTO v_bank
      FROM public.bank_accounts
      WHERE id = v_line.bank_account_id
        AND branch_id = v_branch_id
        AND is_active = TRUE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Quỹ/tài khoản ngân hàng không hoạt động hoặc không thuộc chi nhánh.';
      END IF;
      IF v_bank.gl_account_code <> v_line.account_code THEN
        RAISE EXCEPTION 'Tài khoản sổ cái của quỹ/ngân hàng % không khớp dòng bút toán.', v_bank.code;
      END IF;
      v_has_bank_line := TRUE;
      IF p_entry_type IN ('RECEIPT', 'BANK_IN') AND v_line.debit <= 0 THEN
        RAISE EXCEPTION 'Dòng quỹ/ngân hàng của phiếu thu/nhận tiền phải ghi bên Nợ.';
      ELSIF p_entry_type IN ('PAYMENT', 'BANK_OUT') AND v_line.credit <= 0 THEN
        RAISE EXCEPTION 'Dòng quỹ/ngân hàng của phiếu chi/chuyển tiền phải ghi bên Có.';
      END IF;
    END IF;

    v_line_no := v_line_no + 1;
    v_debit_total := v_debit_total + v_line.debit;
    v_credit_total := v_credit_total + v_line.credit;
  END LOOP;

  IF v_line_no < 2 OR v_debit_total <= 0 OR v_debit_total <> v_credit_total THEN
    RAISE EXCEPTION 'Bút toán không cân bằng: SUM(debit) = %, SUM(credit) = %.', v_debit_total, v_credit_total;
  END IF;
  IF p_entry_type IN ('RECEIPT', 'PAYMENT', 'BANK_IN', 'BANK_OUT')
    AND NOT v_has_bank_line THEN
    RAISE EXCEPTION 'Bút toán thu/chi cần gắn ít nhất một quỹ hoặc tài khoản ngân hàng.';
  END IF;

  IF p_entry_id IS NULL THEN
    INSERT INTO public.journal_entries (
      branch_id, entry_no, entry_date, entry_type, description,
      status, created_by
    ) VALUES (
      v_branch_id, UPPER(BTRIM(p_entry_no)), p_entry_date, p_entry_type,
      BTRIM(p_description), 'DRAFT', (SELECT auth.uid())
    )
    RETURNING id INTO v_entry_id;
  ELSE
    UPDATE public.journal_entries
    SET entry_no = UPPER(BTRIM(p_entry_no)),
        entry_date = p_entry_date,
        entry_type = p_entry_type,
        description = BTRIM(p_description)
    WHERE id = p_entry_id;
    v_entry_id := p_entry_id;
    DELETE FROM public.journal_lines
    WHERE entry_id = v_entry_id;
  END IF;

  v_line_no := 0;
  FOR v_line IN
    SELECT *
    FROM jsonb_to_recordset(p_lines) AS x(
      account_code TEXT,
      partner_id UUID,
      bank_account_id UUID,
      debit NUMERIC,
      credit NUMERIC,
      description TEXT
    )
  LOOP
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (
      entry_id, line_no, account_code, partner_id, bank_account_id,
      debit, credit, description
    ) VALUES (
      v_entry_id, v_line_no, v_line.account_code, v_line.partner_id,
      v_line.bank_account_id, v_line.debit, v_line.credit,
      NULLIF(BTRIM(v_line.description), '')
    );
  END LOOP;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (
    v_branch_id, (SELECT auth.uid()),
    CASE WHEN p_entry_id IS NULL THEN 'CREATE' ELSE 'UPDATE' END,
    'journal_entries', v_entry_id, UPPER(BTRIM(p_entry_no))
  );

  RETURN v_entry_id;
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
  v_line_count INT;
  v_debit_total NUMERIC(18, 2);
  v_credit_total NUMERIC(18, 2);
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('accounting.approve') THEN
    RAISE EXCEPTION 'Bạn không có quyền accounting.approve để duyệt bút toán.';
  END IF;

  SELECT * INTO v_entry
  FROM public.journal_entries
  WHERE id = p_entry_id
    AND branch_id = app_private.current_branch_id()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy bút toán trong chi nhánh của bạn.';
  END IF;
  IF v_entry.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Chỉ bút toán DRAFT mới được duyệt (hiện tại: %).', v_entry.status;
  END IF;

  SELECT COUNT(*), COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0)
  INTO v_line_count, v_debit_total, v_credit_total
  FROM public.journal_lines
  WHERE entry_id = p_entry_id;
  IF v_line_count < 2 OR v_debit_total <= 0 OR v_debit_total <> v_credit_total THEN
    RAISE EXCEPTION 'Không thể duyệt bút toán không cân bằng: Nợ %, Có %.', v_debit_total, v_credit_total;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.journal_lines jl
    JOIN public.chart_of_accounts coa ON coa.code = jl.account_code
    WHERE jl.entry_id = p_entry_id
      AND (
        NOT coa.is_active
        OR NOT coa.is_detail
        OR (coa.track_partner AND jl.partner_id IS NULL)
      )
  ) OR EXISTS (
    SELECT 1
    FROM public.journal_lines jl
    LEFT JOIN public.partners p ON p.id = jl.partner_id
    WHERE jl.entry_id = p_entry_id
      AND jl.partner_id IS NOT NULL
      AND (p.id IS NULL OR NOT p.is_active)
  ) OR EXISTS (
    SELECT 1
    FROM public.journal_lines jl
    LEFT JOIN public.bank_accounts ba ON ba.id = jl.bank_account_id
    WHERE jl.entry_id = p_entry_id
      AND jl.bank_account_id IS NOT NULL
      AND (ba.id IS NULL OR NOT ba.is_active OR ba.branch_id <> v_entry.branch_id
        OR ba.gl_account_code <> jl.account_code)
  ) THEN
    RAISE EXCEPTION 'Tài khoản, đối tượng hoặc quỹ/ngân hàng không còn hợp lệ; không thể duyệt.';
  END IF;

  UPDATE public.journal_entries
  SET status = 'APPROVED',
      approved_by = (SELECT auth.uid()),
      approved_at = NOW()
  WHERE id = p_entry_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code)
  VALUES (
    v_entry.branch_id, (SELECT auth.uid()), 'APPROVE',
    'journal_entries', v_entry.id, v_entry.entry_no
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_journal_entry(
  p_entry_id UUID,
  p_reason TEXT DEFAULT 'Hủy bút toán'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_entry public.journal_entries%ROWTYPE;
  v_reversal_id UUID;
  v_reversal_no VARCHAR(40);
  v_reason TEXT := COALESCE(NULLIF(BTRIM(p_reason), ''), 'Hủy bút toán');
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('accounting.delete') THEN
    RAISE EXCEPTION 'Bạn không có quyền accounting.delete để hủy bút toán.';
  END IF;

  SELECT * INTO v_entry
  FROM public.journal_entries
  WHERE id = p_entry_id
    AND branch_id = app_private.current_branch_id()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy bút toán trong chi nhánh của bạn.';
  END IF;
  IF v_entry.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Bút toán % đã bị hủy trước đó.', v_entry.entry_no;
  END IF;

  IF v_entry.status = 'APPROVED' THEN
    v_reversal_id := gen_random_uuid();
    v_reversal_no := 'REV-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' ||
      UPPER(LEFT(REPLACE(v_reversal_id::TEXT, '-', ''), 8));

    INSERT INTO public.journal_entries (
      id, branch_id, entry_no, entry_date, entry_type, description,
      source_doc_type, source_doc_id, status, reversal_of_id,
      approved_by, approved_at, created_by
    ) VALUES (
      v_reversal_id, v_entry.branch_id, v_reversal_no, CURRENT_DATE, 'REVERSAL',
      'Đảo bút toán ' || v_entry.entry_no || ': ' || v_reason,
      v_entry.source_doc_type, v_entry.source_doc_id, 'APPROVED', v_entry.id,
      (SELECT auth.uid()), NOW(), (SELECT auth.uid())
    );

    INSERT INTO public.journal_lines (
      entry_id, line_no, account_code, partner_id, bank_account_id,
      debit, credit, description
    )
    SELECT
      v_reversal_id, line_no, account_code, partner_id, bank_account_id,
      credit, debit, 'Đảo: ' || COALESCE(description, '')
    FROM public.journal_lines
    WHERE entry_id = p_entry_id
    ORDER BY line_no;

    INSERT INTO public.document_links (
      branch_id, source_doc_type, source_doc_id, source_doc_no,
      target_doc_type, target_doc_id, target_doc_no, link_type, note, created_by
    ) VALUES (
      v_entry.branch_id, 'JOURNAL', v_entry.id, v_entry.entry_no,
      'JOURNAL', v_reversal_id, v_reversal_no, 'REVERSES', v_reason,
      (SELECT auth.uid())
    );
  END IF;

  UPDATE public.journal_entries
  SET status = 'CANCELLED',
      cancelled_by = (SELECT auth.uid()),
      cancelled_at = NOW()
  WHERE id = p_entry_id;

  INSERT INTO public.audit_logs (branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data)
  VALUES (
    v_entry.branch_id, (SELECT auth.uid()), 'CANCEL',
    'journal_entries', v_entry.id, v_entry.entry_no,
    jsonb_build_object('reason', v_reason, 'reversal_id', v_reversal_id)
  );

  RETURN v_reversal_id;
END;
$$;

CREATE OR REPLACE VIEW public.v_account_balances AS
SELECT
  je.branch_id,
  coa.code AS account_code,
  coa.name AS account_name,
  coa.account_group,
  coa.normal_side,
  COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.debit ELSE 0 END), 0) AS total_debit,
  COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.credit ELSE 0 END), 0) AS total_credit,
  CASE
    WHEN coa.normal_side = 'DEBIT'
      THEN COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.debit - jl.credit ELSE 0 END), 0)
    ELSE COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.credit - jl.debit ELSE 0 END), 0)
  END AS balance
FROM public.chart_of_accounts coa
LEFT JOIN public.journal_lines jl ON jl.account_code = coa.code
LEFT JOIN public.journal_entries je
  ON je.id = jl.entry_id
 AND (
 je.status = 'APPROVED'
 OR (je.status = 'CANCELLED' AND je.approved_at IS NOT NULL)
 )
GROUP BY je.branch_id, coa.code, coa.name, coa.account_group, coa.normal_side;

CREATE OR REPLACE VIEW public.v_partner_balances AS
SELECT
je.branch_id,
p.id AS partner_id,
p.code AS partner_code,
p.name AS partner_name,
p.partner_type,
jl.account_code,
SUM(jl.debit) AS total_debit,
SUM(jl.credit) AS total_credit,
SUM(jl.debit - jl.credit) AS net_balance
FROM public.journal_lines jl
JOIN public.journal_entries je ON je.id = jl.entry_id
JOIN public.partners p ON p.id = jl.partner_id
WHERE (
  je.status = 'APPROVED'
  OR (je.status = 'CANCELLED' AND je.approved_at IS NOT NULL)
)
AND jl.account_code IN ('131', '331')
GROUP BY je.branch_id, p.id, p.code, p.name, p.partner_type, jl.account_code;

REVOKE ALL ON FUNCTION public.save_journal_entry(UUID, TEXT, DATE, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_journal_entry(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_journal_entry(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_journal_entry(UUID, TEXT, DATE, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_journal_entry(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_journal_entry(UUID, TEXT) TO authenticated;
