-- =============================================================================
-- 0005_accounting_hr_gw.sql
-- Phân hệ 5: Kế toán kép & Công nợ (Thu/Chi, Nợ/Có, TSCĐ)
-- Phân hệ 6: Nhân sự & Tiền lương
-- Phân hệ 7: Groupware & Phê duyệt
-- =============================================================================

-- -----------------------------------------------------------------------------
-- PHÂN HỆ 5: KẾ TOÁN KÉP & TÀI SẢN CỐ ĐỊNH
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS journal_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID NOT NULL REFERENCES branches(id),
  entry_no        VARCHAR(40) NOT NULL UNIQUE,
  entry_date      DATE NOT NULL DEFAULT CURRENT_DATE,
  entry_type      VARCHAR(30) NOT NULL CHECK (entry_type IN (
    'GENERAL', 'RECEIPT', 'PAYMENT', 'BANK_IN', 'BANK_OUT',
    'SALES', 'PURCHASE', 'COGS', 'PAYROLL', 'DEPRECIATION', 'REVERSAL'
  )),
  description     TEXT NOT NULL,
  source_doc_type VARCHAR(50),
  source_doc_id   UUID,
  status          doc_status NOT NULL DEFAULT 'DRAFT',
  reversal_of_id  UUID REFERENCES journal_entries(id),
  approved_by     UUID REFERENCES auth.users(id),
  approved_at     TIMESTAMPTZ,
  cancelled_by    UUID REFERENCES auth.users(id),
  cancelled_at    TIMESTAMPTZ,
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_je_date_status ON journal_entries (entry_date DESC, status);
CREATE TRIGGER trg_je_updated_at
  BEFORE UPDATE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_je_no_delete
  BEFORE DELETE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();

CREATE TABLE IF NOT EXISTS journal_lines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id        UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  line_no         INT NOT NULL,
  account_code    VARCHAR(20) NOT NULL REFERENCES chart_of_accounts(code),
  partner_id      UUID REFERENCES partners(id),
  bank_account_id UUID REFERENCES bank_accounts(id),
  debit           NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit          NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  description     VARCHAR(250),
  UNIQUE (entry_id, line_no),
  CONSTRAINT chk_debit_or_credit CHECK (
    (debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_jl_account ON journal_lines (account_code);
CREATE INDEX IF NOT EXISTS idx_jl_partner ON journal_lines (partner_id) WHERE partner_id IS NOT NULL;

-- Ràng buộc cứng: Mọi bút toán APPROVED/đã post bắt buộc SUM(debit) = SUM(credit) > 0
CREATE OR REPLACE FUNCTION check_journal_entry_balanced()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_entry_id UUID;
  v_status doc_status;
  v_debit NUMERIC(18, 2);
  v_credit NUMERIC(18, 2);
BEGIN
  v_entry_id := COALESCE(NEW.entry_id, OLD.entry_id);
  SELECT status INTO v_status FROM journal_entries WHERE id = v_entry_id;

  IF v_status = 'APPROVED' THEN
    SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0)
      INTO v_debit, v_credit
      FROM journal_lines
     WHERE entry_id = v_entry_id;

    IF v_debit <= 0 OR v_debit <> v_credit THEN
      RAISE EXCEPTION 'Bút toán % không cân bằng: SUM(debit)=%, SUM(credit)=%',
        v_entry_id, v_debit, v_credit;
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION check_journal_header_balanced()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_debit NUMERIC(18, 2);
  v_credit NUMERIC(18, 2);
BEGIN
  IF NEW.status = 'APPROVED' THEN
    SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0)
      INTO v_debit, v_credit
      FROM journal_lines
     WHERE entry_id = NEW.id;

    IF v_debit <= 0 OR v_debit <> v_credit THEN
      RAISE EXCEPTION 'Không thể duyệt bút toán % vì không cân bằng: SUM(debit)=%, SUM(credit)=%',
        NEW.entry_no, v_debit, v_credit;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_jl_balanced ON journal_lines;
CREATE CONSTRAINT TRIGGER trg_check_jl_balanced
  AFTER INSERT OR UPDATE OR DELETE ON journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_journal_entry_balanced();

DROP TRIGGER IF EXISTS trg_check_je_balanced ON journal_entries;
CREATE CONSTRAINT TRIGGER trg_check_je_balanced
  AFTER INSERT OR UPDATE OF status ON journal_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_journal_header_balanced();

-- Tài sản cố định (Fixed Assets)
CREATE TABLE IF NOT EXISTS fixed_assets (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  code                VARCHAR(40) NOT NULL UNIQUE,
  name                VARCHAR(200) NOT NULL,
  acquired_date       DATE NOT NULL,
  original_cost       NUMERIC(18, 2) NOT NULL CHECK (original_cost > 0),
  useful_life_months  INT NOT NULL CHECK (useful_life_months > 0),
  asset_account_code  VARCHAR(20) NOT NULL REFERENCES chart_of_accounts(code),
  accum_depr_account  VARCHAR(20) NOT NULL REFERENCES chart_of_accounts(code),
  expense_account     VARCHAR(20) NOT NULL REFERENCES chart_of_accounts(code),
  status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISPOSED')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- PHÂN HỆ 6: NHÂN SỰ & TIỀN LƯƠNG
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID NOT NULL REFERENCES branches(id),
  code            VARCHAR(30) NOT NULL UNIQUE,
  full_name       VARCHAR(150) NOT NULL,
  department      VARCHAR(100) NOT NULL,
  position        VARCHAR(100) NOT NULL,
  email           VARCHAR(150),
  phone           VARCHAR(40),
  hire_date       DATE NOT NULL,
  base_salary     NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (base_salary >= 0),
  allowance       NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (allowance >= 0),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON employees
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS attendances (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id     UUID NOT NULL REFERENCES employees(id),
  work_date       DATE NOT NULL,
  check_in        TIMESTAMPTZ,
  check_out       TIMESTAMPTZ,
  status          VARCHAR(20) NOT NULL DEFAULT 'PRESENT' CHECK (status IN ('PRESENT', 'ABSENT', 'LATE', 'LEAVE', 'HOLIDAY')),
  overtime_hours  NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (overtime_hours >= 0),
  note            TEXT,
  UNIQUE (employee_id, work_date)
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id     UUID NOT NULL REFERENCES employees(id),
  leave_type      VARCHAR(30) NOT NULL CHECK (leave_type IN ('ANNUAL', 'SICK', 'UNPAID', 'OTHER')),
  from_date       DATE NOT NULL,
  to_date         DATE NOT NULL,
  total_days      NUMERIC(5, 2) NOT NULL CHECK (total_days > 0),
  reason          TEXT,
  status          doc_status NOT NULL DEFAULT 'DRAFT',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_leave_dates CHECK (to_date >= from_date)
);

CREATE TABLE IF NOT EXISTS payrolls (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID NOT NULL REFERENCES branches(id),
  payroll_no      VARCHAR(40) NOT NULL UNIQUE,
  period_ym       CHAR(6) NOT NULL, -- YYYYMM
  status          doc_status NOT NULL DEFAULT 'DRAFT',
  total_gross     NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_deduction NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_net       NUMERIC(18, 2) NOT NULL DEFAULT 0,
  journal_entry_id UUID REFERENCES journal_entries(id),
  created_by      UUID REFERENCES auth.users(id),
  approved_by     UUID REFERENCES auth.users(id),
  approved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payroll_lines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_id      UUID NOT NULL REFERENCES payrolls(id) ON DELETE RESTRICT,
  employee_id     UUID NOT NULL REFERENCES employees(id),
  work_days       NUMERIC(5, 2) NOT NULL DEFAULT 0,
  base_salary     NUMERIC(18, 2) NOT NULL DEFAULT 0,
  allowance       NUMERIC(18, 2) NOT NULL DEFAULT 0,
  overtime_pay    NUMERIC(18, 2) NOT NULL DEFAULT 0,
  deductions      NUMERIC(18, 2) NOT NULL DEFAULT 0,
  net_salary      NUMERIC(18, 2) NOT NULL DEFAULT 0,
  UNIQUE (payroll_id, employee_id)
);

-- -----------------------------------------------------------------------------
-- PHÂN HỆ 7: GROUPWARE & PHÊ DUYỆT
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS approval_requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID NOT NULL REFERENCES branches(id),
  request_no      VARCHAR(40) NOT NULL UNIQUE,
  title           VARCHAR(250) NOT NULL,
  content         TEXT,
  ref_doc_type    VARCHAR(50),
  ref_doc_id      UUID,
  status          VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  current_step    INT NOT NULL DEFAULT 1,
  requester_id    UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_approval_req_updated_at
  BEFORE UPDATE ON approval_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS approval_steps (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id      UUID NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
  step_order      INT NOT NULL,
  approver_id     UUID REFERENCES auth.users(id),
  approver_role   VARCHAR(50),
  decision        VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (decision IN ('PENDING', 'APPROVED', 'REJECTED')),
  comment         TEXT,
  decided_at      TIMESTAMPTZ,
  UNIQUE (request_id, step_order)
);

CREATE TABLE IF NOT EXISTS announcements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID REFERENCES branches(id),
  title           VARCHAR(250) NOT NULL,
  body            TEXT NOT NULL,
  is_pinned       BOOLEAN NOT NULL DEFAULT FALSE,
  author_id       UUID REFERENCES auth.users(id),
  published_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID REFERENCES branches(id),
  title           VARCHAR(200) NOT NULL,
  description     TEXT,
  start_at        TIMESTAMPTZ NOT NULL,
  end_at          TIMESTAMPTZ NOT NULL,
  owner_id        UUID REFERENCES auth.users(id),
  is_company_wide BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_event_time CHECK (end_at >= start_at)
);
