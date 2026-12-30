-- =============================================================================
-- 0001_core_system.sql
-- Phân hệ 1: Hệ thống & Phân quyền (RBAC, Audit Log, Chi nhánh) + document_links
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Enum chuẩn cho vòng đời chứng từ (Quy tắc 2: AGENTS.md)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'doc_status') THEN
    CREATE TYPE doc_status AS ENUM ('DRAFT', 'APPROVED', 'CANCELLED');
  END IF;
END $$;

-- Hàm cập nhật updated_at tự động
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Ngăn chặn DELETE cứng trên các bảng chứng từ/sổ cái
CREATE OR REPLACE FUNCTION prevent_hard_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Không được phép xóa cứng bản ghi trên bảng %. Vui lòng chuyển trạng thái sang CANCELLED.', TG_TABLE_NAME;
END;
$$;

-- Ngăn chặn UPDATE trên bảng sổ cái append-only
CREATE OR REPLACE FUNCTION prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Bảng sổ cái % là bất biến (append-only). Không được phép % trực tiếp.', TG_TABLE_NAME, TG_OP;
END;
$$;

-- 1. Chi nhánh (Branches)
CREATE TABLE IF NOT EXISTS branches (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(30) NOT NULL UNIQUE,
  name        VARCHAR(150) NOT NULL,
  address     TEXT,
  phone       VARCHAR(30),
  tax_code    VARCHAR(30),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_branches_updated_at
  BEFORE UPDATE ON branches
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Vai trò & Quyền hạn (RBAC)
CREATE TABLE IF NOT EXISTS roles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(50) NOT NULL UNIQUE,
  name        VARCHAR(100) NOT NULL,
  description TEXT,
  is_system   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS permissions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(100) NOT NULL UNIQUE, -- VD: inventory.approve, accounting.post
  module      VARCHAR(50) NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id       UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- 3. Hồ sơ người dùng mở rộng từ auth.users
CREATE TABLE IF NOT EXISTS user_profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_code VARCHAR(30) UNIQUE,
  full_name   VARCHAR(150) NOT NULL,
  email       VARCHAR(255) NOT NULL UNIQUE,
  branch_id   UUID REFERENCES branches(id),
  role_id     UUID REFERENCES roles(id),
  department  VARCHAR(100),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. Nhật ký thao tác (Audit Log) - Append-only
CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  branch_id   UUID REFERENCES branches(id),
  actor_id    UUID REFERENCES auth.users(id),
  action      VARCHAR(50) NOT NULL, -- CREATE | UPDATE | APPROVE | CANCEL | LOGIN | EXPORT
  entity_type VARCHAR(80) NOT NULL,
  entity_id   UUID,
  entity_code VARCHAR(80),
  old_data    JSONB,
  new_data    JSONB,
  ip_address  INET,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

-- 5. Bảng liên kết chứng từ (Quy tắc 3: AGENTS.md)
-- Mọi luồng kế thừa (Báo giá -> PO/SO -> Phiếu kho -> Hóa đơn -> Trả hàng, Bảng lương -> Bút toán)
CREATE TABLE IF NOT EXISTS document_links (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID REFERENCES branches(id),
  source_doc_type VARCHAR(50) NOT NULL, -- QUOTATION | SO | PO | DELIVERY | RECEIPT | SALES_INVOICE | PURCHASE_INVOICE | SALES_RETURN | PURCHASE_RETURN | PRODUCTION_ORDER | PAYROLL
  source_doc_id   UUID NOT NULL,
  source_doc_no   VARCHAR(60),
  target_doc_type VARCHAR(50) NOT NULL,
  target_doc_id   UUID NOT NULL,
  target_doc_no   VARCHAR(60),
  link_type       VARCHAR(40) NOT NULL DEFAULT 'CONVERTED_TO', -- CONVERTED_TO | FULFILLED_BY | INVOICED_BY | RETURNED_BY | POSTED_AS | REVERSES
  note            TEXT,
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_document_links UNIQUE (source_doc_type, source_doc_id, target_doc_type, target_doc_id, link_type),
  CONSTRAINT chk_no_self_link CHECK (NOT (source_doc_type = target_doc_type AND source_doc_id = target_doc_id))
);

CREATE INDEX IF NOT EXISTS idx_doc_links_source ON document_links (source_doc_type, source_doc_id);
CREATE INDEX IF NOT EXISTS idx_doc_links_target ON document_links (target_doc_type, target_doc_id);

-- 6. Bộ đếm số chứng từ tự động
CREATE TABLE IF NOT EXISTS document_sequences (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id   UUID NOT NULL REFERENCES branches(id),
  doc_type    VARCHAR(40) NOT NULL,
  prefix      VARCHAR(20) NOT NULL,
  period_ym   CHAR(6) NOT NULL, -- YYYYMM
  last_number INT NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, doc_type, period_ym)
);
