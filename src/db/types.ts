export type OrderStatus = "Paid" | "Partial" | "Unpaid";
export type TxType = "income" | "expense";

export interface Customer {
  id: number;
  name: string;
  phone: string | null;
  company_name: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
}

export interface CustomerRow extends Customer {
  billed: number;
  pending: number;
}

export interface Product {
  id: number;
  name: string;
  category: string | null;
  unit: string | null;
  description: string | null;
  is_active: number;
}

export interface Variant {
  id: number;
  product_id: number;
  variant_name: string;
  sku: string | null;
  cost_price: number;
  sale_price: number;
  stock_qty: number;
  low_stock_alert: number;
  product_name?: string;
  product_category?: string | null;
}

export interface Movement {
  id: number;
  variant_id: number;
  change_qty: number;
  reason: string;
  notes: string | null;
  created_at: string;
  variant_name?: string;
  product_name?: string;
}

export interface Order {
  id: number;
  invoice_no: string | null;
  customer_id: number | null;
  order_date: string;
  total_amount: number;
  discount: number;
  net_amount: number;
  paid_amount: number;
  due_amount: number;
  status: OrderStatus;
  notes: string | null;
  created_at: string;
  customer_name?: string | null;
  customer_phone?: string | null;
}

export interface OrderItem {
  id: number;
  order_id: number;
  variant_id: number;
  qty: number;
  unit_cost: number;
  unit_price: number;
  subtotal: number;
  variant_name?: string;
  product_name?: string;
  sku?: string | null;
}

export interface Payment {
  id: number;
  order_id: number;
  payment_date: string;
  amount: number;
  payment_method: string;
  notes: string | null;
  invoice_no?: string | null;
  customer_name?: string | null;
}

export interface Category {
  id: number;
  name: string;
  type: TxType;
}

export interface Transaction {
  id: number;
  category_id: number;
  type: TxType;
  amount: number;
  transaction_date: string;
  reference_order_id: number | null;
  description: string | null;
  category_name?: string;
  invoice_no?: string | null;
}
