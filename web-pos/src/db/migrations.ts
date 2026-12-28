/**
 * Versioned schema. Each migration runs once, atomically, on first launch
 * (and on every later launch only if a new version was added).
 * Never edit a migration that has shipped; add a new version instead.
 */
export interface Migration {
  version: number;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT,
        company_name TEXT,
        address TEXT,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE INDEX idx_customers_phone ON customers(phone)`,
      `CREATE INDEX idx_customers_name ON customers(name)`,

      `CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT,
        unit TEXT,
        description TEXT,
        is_active INTEGER NOT NULL DEFAULT 1
      )`,

      `CREATE TABLE product_variants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id),
        variant_name TEXT NOT NULL,
        sku TEXT UNIQUE,
        cost_price REAL NOT NULL DEFAULT 0,
        sale_price REAL NOT NULL DEFAULT 0,
        stock_qty REAL NOT NULL DEFAULT 0,
        low_stock_alert REAL NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX idx_variants_product ON product_variants(product_id)`,

      `CREATE TABLE stock_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        variant_id INTEGER NOT NULL REFERENCES product_variants(id),
        change_qty REAL NOT NULL,
        reason TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE INDEX idx_movements_variant ON stock_movements(variant_id)`,

      `CREATE TABLE orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_no TEXT UNIQUE,
        customer_id INTEGER REFERENCES customers(id),
        order_date TEXT NOT NULL,
        total_amount REAL NOT NULL DEFAULT 0,
        discount REAL NOT NULL DEFAULT 0,
        net_amount REAL NOT NULL DEFAULT 0,
        paid_amount REAL NOT NULL DEFAULT 0,
        due_amount REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL CHECK (status IN ('Paid','Partial','Unpaid')),
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE INDEX idx_orders_date ON orders(order_date)`,
      `CREATE INDEX idx_orders_customer ON orders(customer_id)`,

      `CREATE TABLE order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL REFERENCES orders(id),
        variant_id INTEGER NOT NULL REFERENCES product_variants(id),
        qty REAL NOT NULL,
        unit_cost REAL NOT NULL,
        unit_price REAL NOT NULL,
        subtotal REAL NOT NULL
      )`,
      `CREATE INDEX idx_items_order ON order_items(order_id)`,
      `CREATE INDEX idx_items_variant ON order_items(variant_id)`,

      `CREATE TABLE order_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL REFERENCES orders(id),
        payment_date TEXT NOT NULL,
        amount REAL NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'Cash',
        notes TEXT
      )`,
      `CREATE INDEX idx_payments_order ON order_payments(order_id)`,
      `CREATE INDEX idx_payments_date ON order_payments(payment_date)`,

      `CREATE TABLE finance_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('income','expense')),
        UNIQUE (name, type)
      )`,

      `CREATE TABLE transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER NOT NULL REFERENCES finance_categories(id),
        type TEXT NOT NULL CHECK (type IN ('income','expense')),
        amount REAL NOT NULL,
        transaction_date TEXT NOT NULL,
        reference_order_id INTEGER REFERENCES orders(id),
        description TEXT
      )`,
      `CREATE INDEX idx_transactions_date ON transactions(transaction_date)`,

      // Default categories. "Sales Receipts" is used automatically for order payments.
      `INSERT INTO finance_categories (name, type) VALUES
        ('Sales Receipts','income'),
        ('Other Income','income'),
        ('Rent','expense'),
        ('Salaries','expense'),
        ('Utilities','expense'),
        ('Materials','expense'),
        ('Transport','expense')`,
    ],
  },
  {
    version: 2,
    statements: [
      // Each invoice payment's finance entry is linked to it, so editing or deleting a payment updates both.
      `ALTER TABLE transactions ADD COLUMN payment_id INTEGER`,
      `UPDATE transactions SET payment_id = (
         SELECT op.id FROM order_payments op
         WHERE op.order_id = transactions.reference_order_id
           AND op.amount = transactions.amount
           AND op.payment_date = transactions.transaction_date
         ORDER BY op.id LIMIT 1)
       WHERE payment_id IS NULL AND reference_order_id IS NOT NULL`,
      `CREATE INDEX idx_transactions_payment ON transactions(payment_id)`,
    ],
  },
];
