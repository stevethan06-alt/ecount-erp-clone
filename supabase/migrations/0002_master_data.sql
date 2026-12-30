-- =============================================================================
-- 0002_master_data.sql
-- Phân hệ 2: Danh mục nền (Hàng hóa, Kho, KH/NCC, TK Kế toán, Quỹ/Ngân hàng)
-- KHÔNG có cột tồn kho hay công nợ tĩnh có thể sửa tay!
-- =============================================================================

-- 1. Nhóm hàng hóa
CREATE TABLE IF NOT EXISTS item_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(30) NOT NULL UNIQUE,
  name        VARCHAR(120) NOT NULL,
  parent_id   UUID REFERENCES item_categories(id),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Hàng hóa / Vật tư / Thành phẩm
-- Lưu ý: Không có cột quantity_on_hand. Tồn kho tính từ stock_ledger!
CREATE TABLE IF NOT EXISTS items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                VARCHAR(50) NOT NULL UNIQUE,
  name                VARCHAR(200) NOT NULL,
  spec                VARCHAR(200),
  item_type           VARCHAR(30) NOT NULL CHECK (item_type IN ('GOODS', 'RAW_MATERIAL', 'SEMI_FINISHED', 'FINISHED', 'SERVICE')),
  category_id         UUID REFERENCES item_categories(id),
  unit                VARCHAR(30) NOT NULL,
  barcode             VARCHAR(60),
  standard_purchase_price NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (standard_purchase_price >= 0),
  standard_sale_price     NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (standard_sale_price >= 0),
  vat_rate            NUMERIC(5, 2) NOT NULL DEFAULT 10.00 CHECK (vat_rate >= 0 AND vat_rate <= 100),
  inventory_account_code VARCHAR(20),
  cogs_account_code      VARCHAR(20),
  revenue_account_code   VARCHAR(20),
  safety_stock        NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (safety_stock >= 0),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_items_code_name ON items (code, name);
CREATE TRIGGER trg_items_updated_at
  BEFORE UPDATE ON items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Kho hàng
CREATE TABLE IF NOT EXISTS warehouses (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id   UUID NOT NULL REFERENCES branches(id),
  code        VARCHAR(30) NOT NULL UNIQUE,
  name        VARCHAR(150) NOT NULL,
  wh_type     VARCHAR(30) NOT NULL DEFAULT 'STANDARD' CHECK (wh_type IN ('STANDARD', 'FACTORY', 'OUTSOURCE', 'DEFECTIVE')),
  address     TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_warehouses_updated_at
  BEFORE UPDATE ON warehouses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. Khách hàng / Nhà cung cấp (Partners)
-- Lưu ý: Không có cột debt_balance tĩnh. Công nợ tính từ journal_lines!
CREATE TABLE IF NOT EXISTS partners (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            VARCHAR(40) NOT NULL UNIQUE,
  name            VARCHAR(200) NOT NULL,
  partner_type    VARCHAR(20) NOT NULL CHECK (partner_type IN ('CUSTOMER', 'SUPPLIER', 'BOTH')),
  tax_code        VARCHAR(30),
  phone           VARCHAR(40),
  email           VARCHAR(150),
  address         TEXT,
  contact_person  VARCHAR(120),
  payment_term_days INT NOT NULL DEFAULT 30 CHECK (payment_term_days >= 0),
  credit_limit    NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partners_type ON partners (partner_type, is_active);
CREATE TRIGGER trg_partners_updated_at
  BEFORE UPDATE ON partners
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. Hệ thống tài khoản kế toán (Chart of Accounts)
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            VARCHAR(20) NOT NULL UNIQUE,
  name            VARCHAR(200) NOT NULL,
  account_group   VARCHAR(20) NOT NULL CHECK (account_group IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  normal_side     VARCHAR(10) NOT NULL CHECK (normal_side IN ('DEBIT', 'CREDIT')),
  parent_code     VARCHAR(20) REFERENCES chart_of_accounts(code),
  is_detail       BOOLEAN NOT NULL DEFAULT TRUE,
  track_partner   BOOLEAN NOT NULL DEFAULT FALSE,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Quỹ tiền mặt / Tài khoản ngân hàng
CREATE TABLE IF NOT EXISTS bank_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID NOT NULL REFERENCES branches(id),
  code            VARCHAR(30) NOT NULL UNIQUE,
  name            VARCHAR(150) NOT NULL,
  account_type    VARCHAR(20) NOT NULL CHECK (account_type IN ('CASH', 'BANK')),
  bank_name       VARCHAR(150),
  account_number  VARCHAR(60),
  currency        CHAR(3) NOT NULL DEFAULT 'VND',
  gl_account_code VARCHAR(20) NOT NULL REFERENCES chart_of_accounts(code),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_bank_accounts_updated_at
  BEFORE UPDATE ON bank_accounts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
