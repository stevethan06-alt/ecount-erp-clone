-- Internal approval workflow built on the existing groupware tables.
ALTER TABLE public.approval_requests
  ADD COLUMN IF NOT EXISTS request_type VARCHAR(30),
  ADD COLUMN IF NOT EXISTS estimated_amount NUMERIC(18, 2),
  ADD COLUMN IF NOT EXISTS current_approver_id UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS due_date DATE;

ALTER TABLE public.approval_steps
  ADD COLUMN IF NOT EXISTS acted_by UUID REFERENCES auth.users(id);

ALTER TABLE public.approval_requests
  DROP CONSTRAINT IF EXISTS approval_requests_status_check;

UPDATE public.approval_requests
SET request_type = COALESCE(request_type, 'ERP_DOCUMENT'),
    status = CASE WHEN status = 'PENDING' THEN 'SUBMITTED' ELSE status END;

UPDATE public.approval_requests AS request
SET current_approver_id = step.approver_id
FROM public.approval_steps AS step
WHERE step.request_id = request.id
  AND step.step_order = request.current_step
  AND step.decision = 'PENDING'
  AND request.status = 'SUBMITTED';

ALTER TABLE public.approval_requests
  ALTER COLUMN request_type SET DEFAULT 'ERP_DOCUMENT',
  ALTER COLUMN request_type SET NOT NULL,
  ALTER COLUMN status SET DEFAULT 'DRAFT',
  DROP CONSTRAINT IF EXISTS approval_requests_request_type_check,
  ADD CONSTRAINT approval_requests_status_check
    CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED')),
  ADD CONSTRAINT approval_requests_request_type_check
    CHECK (request_type IN ('PURCHASE', 'ADVANCE', 'PAYMENT', 'ADMINISTRATIVE', 'ERP_DOCUMENT')),
  ADD CONSTRAINT approval_requests_estimated_amount_check
    CHECK (estimated_amount IS NULL OR estimated_amount >= 0);

CREATE INDEX IF NOT EXISTS idx_approval_requests_branch_created
  ON public.approval_requests (branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_approval_requests_waiting
  ON public.approval_requests (branch_id, status, current_step)
  WHERE status = 'SUBMITTED';
CREATE INDEX IF NOT EXISTS idx_approval_steps_pending
  ON public.approval_steps (request_id, step_order)
  WHERE decision = 'PENDING';

-- Groupware users may choose active colleagues in their branch as approvers.
DROP POLICY IF EXISTS user_profiles_groupware_directory ON public.user_profiles;
CREATE POLICY user_profiles_groupware_directory
  ON public.user_profiles FOR SELECT TO authenticated
  USING (
    app_private.is_admin()
    OR (
      app_private.has_permission('groupware.view')
      AND branch_id = app_private.current_branch_id()
    )
  );

-- Remove the broad scaffold policies from migrations 0006 and 0007.
DROP POLICY IF EXISTS auth_read_approval_requests ON public.approval_requests;
DROP POLICY IF EXISTS approval_requests_select ON public.approval_requests;
DROP POLICY IF EXISTS approval_requests_insert ON public.approval_requests;
DROP POLICY IF EXISTS approval_requests_update ON public.approval_requests;
DROP POLICY IF EXISTS approval_requests_delete ON public.approval_requests;
DROP POLICY IF EXISTS auth_read_approval_steps ON public.approval_steps;
DROP POLICY IF EXISTS approval_steps_select ON public.approval_steps;
DROP POLICY IF EXISTS approval_steps_insert ON public.approval_steps;
DROP POLICY IF EXISTS approval_steps_update ON public.approval_steps;
DROP POLICY IF EXISTS approval_steps_delete ON public.approval_steps;

CREATE POLICY approval_requests_select
  ON public.approval_requests FOR SELECT TO authenticated
  USING (
    app_private.is_admin()
    OR (
      app_private.has_permission('groupware.view')
      AND branch_id = app_private.current_branch_id()
    )
  );

CREATE POLICY approval_steps_select
  ON public.approval_steps FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.approval_requests AS request
      WHERE request.id = request_id
        AND (
          app_private.is_admin()
          OR (
            app_private.has_permission('groupware.view')
            AND request.branch_id = app_private.current_branch_id()
          )
        )
    )
  );

REVOKE ALL ON TABLE public.approval_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.approval_steps FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.approval_requests TO authenticated;
GRANT SELECT ON TABLE public.approval_steps TO authenticated;

CREATE OR REPLACE FUNCTION public.save_approval_request(
  p_request_id UUID,
  p_request_no TEXT,
  p_request_type TEXT,
  p_title TEXT,
  p_content TEXT,
  p_ref_doc_type TEXT,
  p_ref_doc_id UUID,
  p_estimated_amount NUMERIC,
  p_branch_id UUID,
  p_due_date DATE,
  p_steps JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_actor UUID := (SELECT auth.uid());
  v_request public.approval_requests%ROWTYPE;
  v_request_id UUID;
  v_step JSONB;
  v_step_order INT;
  v_approver_id UUID;
  v_approver_role TEXT;
  v_permission TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;

  v_permission := CASE WHEN p_request_id IS NULL THEN 'groupware.create' ELSE 'groupware.edit' END;
  IF NOT app_private.has_permission(v_permission) THEN
    RAISE EXCEPTION 'Bạn không có quyền % để lưu phiếu.', v_permission;
  END IF;

  IF NULLIF(BTRIM(p_title), '') IS NULL THEN
    RAISE EXCEPTION 'Tiêu đề phiếu không được để trống.';
  END IF;
  IF p_request_type IS NULL OR p_request_type NOT IN ('PURCHASE', 'ADVANCE', 'PAYMENT', 'ADMINISTRATIVE', 'ERP_DOCUMENT') THEN
    RAISE EXCEPTION 'Loại đề xuất không hợp lệ.';
  END IF;
  IF p_estimated_amount IS NOT NULL AND p_estimated_amount < 0 THEN
    RAISE EXCEPTION 'Số tiền dự kiến không được âm.';
  END IF;
  IF (NULLIF(BTRIM(p_ref_doc_type), '') IS NULL) <> (p_ref_doc_id IS NULL) THEN
    RAISE EXCEPTION 'Loại chứng từ và mã chứng từ liên quan phải được nhập cùng nhau.';
  END IF;
  IF p_steps IS NULL OR jsonb_typeof(p_steps) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Danh sách cấp duyệt phải là một mảng.';
  END IF;
  IF jsonb_array_length(p_steps) = 0 THEN
    RAISE EXCEPTION 'Phiếu cần ít nhất một cấp duyệt.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_steps) WITH ORDINALITY AS item(value, ordinal)
    WHERE COALESCE(item.value->>'step_order', '') !~ '^[1-9][0-9]*$'
  ) THEN
    RAISE EXCEPTION 'Thứ tự mỗi cấp duyệt phải là số nguyên dương.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_steps) WITH ORDINALITY AS item(value, ordinal)
    WHERE item.value->>'step_order' <> item.ordinal::TEXT
       OR (
         (NULLIF(BTRIM(item.value->>'approver_id'), '') IS NULL)
         =
         (NULLIF(BTRIM(item.value->>'approver_role'), '') IS NULL)
       )
  ) THEN
    RAISE EXCEPTION 'Mỗi cấp cần đúng một người duyệt hoặc vai trò duyệt, theo thứ tự liên tục.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_steps) AS item(value)
    WHERE NULLIF(BTRIM(item.value->>'approver_id'), '') IS NOT NULL
      AND (item.value->>'approver_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) THEN
    RAISE EXCEPTION 'Mã người duyệt không hợp lệ.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_steps) AS item(value)
    WHERE NULLIF(BTRIM(item.value->>'approver_id'), '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.user_profiles AS approver
        WHERE approver.id = (item.value->>'approver_id')::UUID
          AND approver.is_active
          AND (
            app_private.is_admin()
            OR approver.branch_id = p_branch_id
          )
      )
  ) THEN
    RAISE EXCEPTION 'Người duyệt phải là tài khoản đang hoạt động.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_steps) AS item(value)
    WHERE NULLIF(BTRIM(item.value->>'approver_role'), '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.roles AS role
        WHERE role.code = UPPER(BTRIM(item.value->>'approver_role'))
      )
  ) THEN
    RAISE EXCEPTION 'Vai trò duyệt không tồn tại.';
  END IF;

  IF p_request_id IS NULL THEN
    IF NULLIF(BTRIM(p_request_no), '') IS NULL THEN
      RAISE EXCEPTION 'Mã phiếu không được để trống.';
    END IF;
    IF p_branch_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.branches AS branch
      WHERE branch.id = p_branch_id AND branch.is_active
    ) THEN
      RAISE EXCEPTION 'Chi nhánh không hợp lệ hoặc đã ngừng hoạt động.';
    END IF;
    IF NOT app_private.is_admin() AND p_branch_id IS DISTINCT FROM app_private.current_branch_id() THEN
      RAISE EXCEPTION 'Bạn chỉ được tạo phiếu tại chi nhánh của mình.';
    END IF;

    INSERT INTO public.approval_requests (
      branch_id, request_no, request_type, title, content, ref_doc_type,
      ref_doc_id, estimated_amount, due_date, requester_id, status, current_step
    ) VALUES (
      p_branch_id, UPPER(BTRIM(p_request_no)), p_request_type, BTRIM(p_title),
      NULLIF(BTRIM(p_content), ''), NULLIF(UPPER(BTRIM(p_ref_doc_type)), ''),
      p_ref_doc_id, p_estimated_amount, p_due_date, v_actor, 'DRAFT', 1
    )
    RETURNING id INTO v_request_id;
  ELSE
    SELECT * INTO v_request
    FROM public.approval_requests
    WHERE id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Không tìm thấy phiếu đề xuất.';
    END IF;
    IF v_request.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Chỉ được sửa phiếu ở trạng thái DRAFT.';
    END IF;
    IF v_request.requester_id IS DISTINCT FROM v_actor AND NOT app_private.is_admin() THEN
      RAISE EXCEPTION 'Chỉ người tạo hoặc Admin mới được sửa bản nháp.';
    END IF;
    IF p_branch_id IS DISTINCT FROM v_request.branch_id THEN
      RAISE EXCEPTION 'Không được đổi chi nhánh của bản nháp.';
    END IF;
    IF NOT app_private.is_admin() AND v_request.branch_id IS DISTINCT FROM app_private.current_branch_id() THEN
      RAISE EXCEPTION 'Bạn không có quyền sửa phiếu ngoài chi nhánh của mình.';
    END IF;

    UPDATE public.approval_requests
    SET request_type = p_request_type,
        title = BTRIM(p_title),
        content = NULLIF(BTRIM(p_content), ''),
        ref_doc_type = NULLIF(UPPER(BTRIM(p_ref_doc_type)), ''),
        ref_doc_id = p_ref_doc_id,
        estimated_amount = p_estimated_amount,
        due_date = p_due_date,
        updated_at = NOW()
    WHERE id = p_request_id;
    v_request_id := p_request_id;
    DELETE FROM public.approval_steps WHERE request_id = v_request_id;
  END IF;

  FOR v_step IN SELECT value FROM jsonb_array_elements(p_steps)
  LOOP
    v_step_order := (v_step->>'step_order')::INT;
    v_approver_id := NULLIF(BTRIM(v_step->>'approver_id'), '')::UUID;
    v_approver_role := NULLIF(UPPER(BTRIM(v_step->>'approver_role')), '');

    INSERT INTO public.approval_steps (
      request_id, step_order, approver_id, approver_role, decision
    ) VALUES (
      v_request_id, v_step_order, v_approver_id, v_approver_role, 'PENDING'
    );
  END LOOP;

  INSERT INTO public.audit_logs (
    branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data
  ) VALUES (
    p_branch_id, v_actor,
    CASE WHEN p_request_id IS NULL THEN 'CREATE' ELSE 'UPDATE' END,
    'approval_requests', v_request_id,
    CASE
      WHEN p_request_id IS NULL THEN UPPER(BTRIM(p_request_no))
      ELSE v_request.request_no
    END,
    jsonb_build_object('status', 'DRAFT', 'request_type', p_request_type, 'title', BTRIM(p_title))
  );

  RETURN v_request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_approval_request(p_request_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_actor UUID := (SELECT auth.uid());
  v_request public.approval_requests%ROWTYPE;
  v_first_step public.approval_steps%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('groupware.create') THEN
    RAISE EXCEPTION 'Bạn không có quyền groupware.create để gửi phiếu.';
  END IF;

  SELECT * INTO v_request
  FROM public.approval_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy phiếu đề xuất.';
  END IF;
  IF v_request.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Chỉ được gửi phiếu ở trạng thái DRAFT.';
  END IF;
  IF v_request.requester_id IS DISTINCT FROM v_actor AND NOT app_private.is_admin() THEN
    RAISE EXCEPTION 'Chỉ người tạo hoặc Admin mới được gửi bản nháp.';
  END IF;
  IF NOT app_private.is_admin() AND v_request.branch_id IS DISTINCT FROM app_private.current_branch_id() THEN
    RAISE EXCEPTION 'Bạn không có quyền gửi phiếu ngoài chi nhánh của mình.';
  END IF;

  SELECT * INTO v_first_step
  FROM public.approval_steps
  WHERE request_id = p_request_id AND step_order = 1 AND decision = 'PENDING'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Phiếu cần có cấp duyệt đầu tiên trước khi gửi.';
  END IF;

  UPDATE public.approval_requests
  SET status = 'SUBMITTED',
      current_step = 1,
      current_approver_id = v_first_step.approver_id,
      updated_at = NOW()
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (
    branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data
  ) VALUES (
    v_request.branch_id, v_actor, 'SUBMIT', 'approval_requests',
    v_request.id, v_request.request_no,
    jsonb_build_object('from', 'DRAFT', 'to', 'SUBMITTED')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.act_approval_step(
  p_request_id UUID,
  p_decision TEXT,
  p_comment TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_actor UUID := (SELECT auth.uid());
  v_request public.approval_requests%ROWTYPE;
  v_step public.approval_steps%ROWTYPE;
  v_next_step public.approval_steps%ROWTYPE;
  v_role_code TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('groupware.approve') THEN
    RAISE EXCEPTION 'Bạn không có quyền groupware.approve.';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('APPROVE', 'REJECT') THEN
    RAISE EXCEPTION 'Thao tác phê duyệt không hợp lệ.';
  END IF;
  IF p_decision = 'REJECT' AND NULLIF(BTRIM(p_comment), '') IS NULL THEN
    RAISE EXCEPTION 'Bắt buộc nhập lý do từ chối.';
  END IF;

  SELECT * INTO v_request
  FROM public.approval_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'SUBMITTED' THEN
    RAISE EXCEPTION 'Phiếu không còn ở trạng thái chờ duyệt.';
  END IF;
  IF v_request.requester_id = v_actor AND NOT app_private.is_admin() THEN
    RAISE EXCEPTION 'Bạn không thể tự phê duyệt phiếu do mình gửi.';
  END IF;
  IF NOT app_private.is_admin() AND v_request.branch_id IS DISTINCT FROM app_private.current_branch_id() THEN
    RAISE EXCEPTION 'Bạn không có quyền duyệt phiếu ngoài chi nhánh của mình.';
  END IF;

  SELECT role.code INTO v_role_code
  FROM public.user_profiles AS profile
  JOIN public.roles AS role ON role.id = profile.role_id
  WHERE profile.id = v_actor AND profile.is_active;

  SELECT * INTO v_step
  FROM public.approval_steps
  WHERE request_id = p_request_id
    AND step_order = v_request.current_step
    AND decision = 'PENDING'
    AND (
      approver_id = v_actor
      OR (approver_id IS NULL AND approver_role = v_role_code)
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Phiếu hiện không được giao cho bạn hoặc vai trò của bạn.';
  END IF;

  UPDATE public.approval_steps
  SET decision = CASE WHEN p_decision = 'APPROVE' THEN 'APPROVED' ELSE 'REJECTED' END,
      comment = NULLIF(BTRIM(p_comment), ''),
      decided_at = NOW(),
      acted_by = v_actor
  WHERE id = v_step.id;

  IF p_decision = 'REJECT' THEN
    UPDATE public.approval_requests
    SET status = 'REJECTED', current_approver_id = NULL, updated_at = NOW()
    WHERE id = p_request_id;
  ELSE
    SELECT * INTO v_next_step
    FROM public.approval_steps
    WHERE request_id = p_request_id
      AND step_order > v_step.step_order
      AND decision = 'PENDING'
    ORDER BY step_order
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.approval_requests
      SET current_step = v_next_step.step_order,
          current_approver_id = v_next_step.approver_id,
          updated_at = NOW()
      WHERE id = p_request_id;
    ELSE
      UPDATE public.approval_requests
      SET status = 'APPROVED', current_approver_id = NULL, updated_at = NOW()
      WHERE id = p_request_id;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data
  ) VALUES (
    v_request.branch_id, v_actor, p_decision, 'approval_requests',
    v_request.id, v_request.request_no,
    jsonb_build_object(
      'step_order', v_step.step_order,
      'comment', NULLIF(BTRIM(p_comment), ''),
      'status', CASE
        WHEN p_decision = 'REJECT' THEN 'REJECTED'
        WHEN v_next_step.id IS NULL THEN 'APPROVED'
        ELSE 'SUBMITTED'
      END
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_approval_request(p_request_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_actor UUID := (SELECT auth.uid());
  v_request public.approval_requests%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa đăng nhập.';
  END IF;
  IF NOT app_private.has_permission('groupware.delete') THEN
    RAISE EXCEPTION 'Bạn không có quyền groupware.delete để hủy phiếu.';
  END IF;

  SELECT * INTO v_request
  FROM public.approval_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy phiếu đề xuất.';
  END IF;
  IF v_request.status NOT IN ('DRAFT', 'SUBMITTED') THEN
    RAISE EXCEPTION 'Chỉ được hủy phiếu chưa hoàn tất.';
  END IF;
  IF v_request.requester_id IS DISTINCT FROM v_actor AND NOT app_private.is_admin() THEN
    RAISE EXCEPTION 'Chỉ người tạo hoặc Admin mới được hủy phiếu.';
  END IF;
  IF NOT app_private.is_admin() AND v_request.branch_id IS DISTINCT FROM app_private.current_branch_id() THEN
    RAISE EXCEPTION 'Bạn không có quyền hủy phiếu ngoài chi nhánh của mình.';
  END IF;

  UPDATE public.approval_requests
  SET status = 'CANCELLED', current_approver_id = NULL, updated_at = NOW()
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (
    branch_id, actor_id, action, entity_type, entity_id, entity_code, new_data
  ) VALUES (
    v_request.branch_id, v_actor, 'CANCEL', 'approval_requests',
    v_request.id, v_request.request_no,
    jsonb_build_object('from', v_request.status, 'to', 'CANCELLED')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_approval_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, NUMERIC, UUID, DATE, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_approval_request(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.act_approval_step(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_approval_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_approval_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, NUMERIC, UUID, DATE, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_approval_request(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.act_approval_step(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_approval_request(UUID) TO authenticated;
