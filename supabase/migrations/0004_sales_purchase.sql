-- =============================================================================
-- 0004_sales_purchase.sql
-- Phân hệ 4: Mua hàng & Bán hàng
-- Luồng: Báo giá -> Đơn hàng (PO/SO) -> Giao/Nhận -> Hóa đơn -> Trả hàng
-- Mọi kế thừa lưu tại `document_links` (migration 0001)
-- =============================================================================

CREATE TABLE IF NOT EXISTS commercial_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID NOT NULL REFERENCES branches(id),
  doc_no          VARCHAR(40) NOT NULL UNIQUE,
  flow            VARCHAR(12) NOT NULL CHECK (flow IN ('SALES', 'PURCHASE')),
  doc_type        VARCHAR(25) NOT NULL CHECK (doc_type IN (
    'QUOTATION',
    'SO', 'PO',
    'DELIVERY', 'RECEIPT',
    'SALES_INVOICE', 'PURCHASE_INVOICE',
    'SALES_RETURN', 'PURCHASE_RETURN'
  )),
  doc_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date        DATE,
  partner_id      UUID NOT NULL REFERENCES partners(id),
  warehouse_id    UUID REFERENCES warehouses(id),
  currency        CHAR(3) NOT NULL DEFAULT 'VND',
  exchange_rate   NUMERIC(18, 6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
  subtotal_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  tax_amount      NUMERIC(18, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_amount    NUMERIC(18, 2) NOT NULL DEFAULT 0,
  status          doc_status NOT NULL DEFAULT 'DRAFT',
  note            TEXT,
  approved_by     UUID REFERENCES auth.users(id),
  approved_at     TIMESTAMPTZ,
  cancelled_by    UUID REFERENCES auth.users(id),
  cancelled_at    TIMESTAMPTZ,
  created_by      UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_docs_flow_type ON commercial_documents (flow, doc_type, doc_date DESC);
CREATE INDEX IF NOT EXISTS idx_comm_docs_partner ON commercial_documents (partner_id, status);

CREATE TRIGGER trg_comm_docs_updated_at
  BEFORE UPDATE ON commercial_documents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_comm_docs_no_delete
  BEFORE DELETE ON commercial_documents
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();

CREATE TABLE IF NOT EXISTS commercial_document_lines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES commercial_documents(id) ON DELETE RESTRICT,
  line_no         INT NOT NULL,
  item_id         UUID NOT NULL REFERENCES items(id),
  description     VARCHAR(250),
  qty             NUMERIC(18, 4) NOT NULL CHECK (qty > 0),
  unit_price      NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  discount_rate   NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (discount_rate >= 0 AND discount_rate <= 100),
  vat_rate        NUMERIC(5, 2) NOT NULL DEFAULT 10 CHECK (vat_rate >= 0 AND vat_rate <= 100),
  line_subtotal   NUMERIC(18, 2) NOT NULL DEFAULT 0,
  line_tax        NUMERIC(18, 2) NOT NULL DEFAULT 0,
  line_total      NUMERIC(18, 2) NOT NULL DEFAULT 0,
  UNIQUE (document_id, line_no)
);
