-- =============================================================================
-- 0003_inventory_mfg.sql
-- Phân hệ 3: Kho & Sản xuất (Nhập/Xuất/Chuyển/Kiểm kê, BOM, Lệnh sản xuất)
-- Mọi biến động tồn kho đi qua bảng bất biến `stock_ledger`
-- =============================================================================

-- 1. Chứng từ kho (Header)
CREATE TABLE IF NOT EXISTS inventory_documents (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id         UUID NOT NULL REFERENCES branches(id),
  doc_no            VARCHAR(40) NOT NULL UNIQUE,
  doc_type          VARCHAR(25) NOT NULL CHECK (doc_type IN ('IN', 'OUT', 'TRANSFER', 'ADJUST', 'PROD_ISSUE', 'PROD_RECEIPT')),
  doc_date          DATE NOT NULL DEFAULT CURRENT_DATE,
  warehouse_id      UUID NOT NULL REFERENCES warehouses(id),
  to_warehouse_id   UUID REFERENCES warehouses(id), -- Chỉ dùng cho TRANSFER
  partner_id        UUID REFERENCES partners(id),
  status            doc_status NOT NULL DEFAULT 'DRAFT',
  reference_note    TEXT,
  reversal_of_id    UUID REFERENCES inventory_documents(id),
  approved_by       UUID REFERENCES auth.users(id),
  approved_at       TIMESTAMPTZ,
  cancelled_by      UUID REFERENCES auth.users(id),
  cancelled_at      TIMESTAMPTZ,
  created_by        UUID REFERENCES auth.users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_transfer_warehouse CHECK (
    (doc_type = 'TRANSFER' AND to_warehouse_id IS NOT NULL AND to_warehouse_id <> warehouse_id)
    OR (doc_type <> 'TRANSFER')
  )
);

CREATE INDEX IF NOT EXISTS idx_inv_docs_date_status ON inventory_documents (doc_date DESC, status);
CREATE TRIGGER trg_inv_docs_updated_at
  BEFORE UPDATE ON inventory_documents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_inv_docs_no_delete
  BEFORE DELETE ON inventory_documents
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();

-- 2. Chi tiết chứng từ kho (Lines)
CREATE TABLE IF NOT EXISTS inventory_document_lines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES inventory_documents(id) ON DELETE RESTRICT,
  line_no         INT NOT NULL,
  item_id         UUID NOT NULL REFERENCES items(id),
  qty             NUMERIC(18, 4) NOT NULL CHECK (qty <> 0), -- ADJUST có thể âm/dương; IN/OUT/TRANSFER nhập dương
  unit_cost       NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  lot_no          VARCHAR(60),
  note            TEXT,
  UNIQUE (document_id, line_no)
);

-- 3. SỔ CÁI KHO (stock_ledger) - APPEND-ONLY (Quy tắc 1: AGENTS.md)
CREATE TABLE IF NOT EXISTS stock_ledger (
  id              BIGSERIAL PRIMARY KEY,
  branch_id       UUID NOT NULL REFERENCES branches(id),
  txn_date        DATE NOT NULL,
  posted_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  document_id     UUID NOT NULL REFERENCES inventory_documents(id),
  document_line_id UUID REFERENCES inventory_document_lines(id),
  doc_no          VARCHAR(40) NOT NULL,
  doc_type        VARCHAR(25) NOT NULL,
  warehouse_id    UUID NOT NULL REFERENCES warehouses(id),
  item_id         UUID NOT NULL REFERENCES items(id),
  lot_no          VARCHAR(60) NOT NULL DEFAULT '',
  qty_in          NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (qty_in >= 0),
  qty_out         NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (qty_out >= 0),
  unit_cost       NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  amount          NUMERIC(18, 2) NOT NULL DEFAULT 0,
  is_reversal     BOOLEAN NOT NULL DEFAULT FALSE,
  reversal_of_doc_id UUID REFERENCES inventory_documents(id),
  created_by      UUID REFERENCES auth.users(id),
  CONSTRAINT chk_one_direction CHECK ((qty_in > 0 AND qty_out = 0) OR (qty_out > 0 AND qty_in = 0))
);

CREATE INDEX IF NOT EXISTS idx_stock_ledger_item_wh ON stock_ledger (warehouse_id, item_id, txn_date);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_doc ON stock_ledger (document_id);

CREATE TRIGGER trg_stock_ledger_immutable
  BEFORE UPDATE OR DELETE ON stock_ledger
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

-- 4. Định mức nguyên vật liệu (BOM)
CREATE TABLE IF NOT EXISTS boms (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              VARCHAR(40) NOT NULL UNIQUE,
  name              VARCHAR(150) NOT NULL,
  finished_item_id  UUID NOT NULL REFERENCES items(id),
  output_qty        NUMERIC(18, 4) NOT NULL DEFAULT 1 CHECK (output_qty > 0),
  version           VARCHAR(20) NOT NULL DEFAULT '1.0',
  is_default        BOOLEAN NOT NULL DEFAULT TRUE,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_boms_updated_at
  BEFORE UPDATE ON boms
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS bom_lines (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bom_id            UUID NOT NULL REFERENCES boms(id) ON DELETE CASCADE,
  line_no           INT NOT NULL,
  material_item_id  UUID NOT NULL REFERENCES items(id),
  qty_required      NUMERIC(18, 4) NOT NULL CHECK (qty_required > 0),
  scrap_rate        NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (scrap_rate >= 0),
  note              TEXT,
  UNIQUE (bom_id, line_no)
);

-- 5. Lệnh sản xuất (Production Orders)
CREATE TABLE IF NOT EXISTS production_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  order_no            VARCHAR(40) NOT NULL UNIQUE,
  bom_id              UUID NOT NULL REFERENCES boms(id),
  finished_item_id    UUID NOT NULL REFERENCES items(id),
  source_warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  target_warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  planned_qty         NUMERIC(18, 4) NOT NULL CHECK (planned_qty > 0),
  completed_qty       NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (completed_qty >= 0),
  order_date          DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date            DATE,
  status              doc_status NOT NULL DEFAULT 'DRAFT',
  note                TEXT,
  created_by          UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_prod_orders_updated_at
  BEFORE UPDATE ON production_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_prod_orders_no_delete
  BEFORE DELETE ON production_orders
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();
