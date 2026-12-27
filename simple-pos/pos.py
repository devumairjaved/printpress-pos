"""Print Press POS - simple stock and sales app.

Runs with Python 3 + Tkinter only (no browser, no internet, no install needed).
Data is stored in a SQLite file in the user's app-data folder.
"""

import csv
import datetime as dt
import os
import sqlite3
import sys
import tkinter as tk
from tkinter import filedialog, messagebox, ttk

APP_NAME = "PrintPressPOS"
CURRENCY = "Rs"


# ---------------------------------------------------------------- storage ---

def data_dir() -> str:
    base = os.environ.get("APPDATA") or os.path.join(os.path.expanduser("~"), "Library", "Application Support")
    path = os.path.join(base, APP_NAME)
    os.makedirs(path, exist_ok=True)
    return path


SCHEMA = """
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT DEFAULT '',
    price REAL NOT NULL DEFAULT 0,
    cost REAL NOT NULL DEFAULT 0,
    stock REAL NOT NULL DEFAULT 0,
    alert REAL NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    customer TEXT DEFAULT '',
    subtotal REAL NOT NULL,
    discount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL,
    paid REAL NOT NULL,
    due REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    name TEXT NOT NULL,
    qty REAL NOT NULL,
    price REAL NOT NULL,
    cost REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id),
    change REAL NOT NULL,
    reason TEXT NOT NULL,
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL
);
"""


class Store:
    """All database work. The GUI only calls these methods."""

    def __init__(self, path: str):
        self.path = path
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)

    @staticmethod
    def now() -> str:
        return dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # products -------------------------------------------------------------
    def products(self, search: str = "", active_only: bool = True):
        sql = "SELECT * FROM products WHERE 1=1"
        args = []
        if active_only:
            sql += " AND active = 1"
        if search.strip():
            sql += " AND (name LIKE ? OR category LIKE ?)"
            args += [f"%{search.strip()}%"] * 2
        return self.db.execute(sql + " ORDER BY name", args).fetchall()

    def product(self, pid: int):
        return self.db.execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone()

    def low_stock(self):
        return self.db.execute(
            "SELECT * FROM products WHERE active = 1 AND alert > 0 AND stock <= alert ORDER BY name"
        ).fetchall()

    def save_product(self, data: dict, pid=None) -> int:
        name = data["name"].strip()
        if not name:
            raise ValueError("Product name is required.")
        if data["price"] < 0 or data["cost"] < 0:
            raise ValueError("Prices cannot be negative.")
        if pid is None:
            cur = self.db.execute(
                "INSERT INTO products (name, category, price, cost, stock, alert) VALUES (?,?,?,?,?,?)",
                (name, data["category"].strip(), data["price"], data["cost"], data["stock"], data["alert"]),
            )
            new_id = cur.lastrowid
            if data["stock"]:
                self._move(new_id, data["stock"], "Opening stock", "")
        else:
            self.db.execute(
                "UPDATE products SET name=?, category=?, price=?, cost=?, alert=? WHERE id=?",
                (name, data["category"].strip(), data["price"], data["cost"], data["alert"], pid),
            )
            new_id = pid
        self.db.commit()
        return new_id

    def deactivate_product(self, pid: int):
        self.db.execute("UPDATE products SET active = 0 WHERE id = ?", (pid,))
        self.db.commit()

    def adjust_stock(self, pid: int, change: float, reason: str, note: str = ""):
        row = self.product(pid)
        if row is None:
            raise ValueError("Product not found.")
        if change == 0:
            raise ValueError("Enter a quantity.")
        if row["stock"] + change < 0:
            raise ValueError(f"Cannot remove {-change:g}. Only {row['stock']:g} in stock.")
        self.db.execute("UPDATE products SET stock = stock + ? WHERE id = ?", (change, pid))
        self._move(pid, change, reason, note)
        self.db.commit()

    def _move(self, pid, change, reason, note):
        self.db.execute(
            "INSERT INTO movements (product_id, change, reason, note, created_at) VALUES (?,?,?,?,?)",
            (pid, change, reason, note, self.now()),
        )

    def movements(self, limit: int = 300):
        return self.db.execute(
            """SELECT m.*, p.name FROM movements m JOIN products p ON p.id = m.product_id
               ORDER BY m.id DESC LIMIT ?""",
            (limit,),
        ).fetchall()

    # sales ----------------------------------------------------------------
    def create_sale(self, lines, discount: float, paid: float, customer: str = ""):
        """lines: list of (product_id, qty, unit_price). Saves everything or nothing."""
        if not lines:
            raise ValueError("Add at least one product.")
        subtotal = 0.0
        needed = {}
        for pid, qty, price in lines:
            if qty <= 0:
                raise ValueError("Quantity must be more than zero.")
            if price < 0:
                raise ValueError("Price cannot be negative.")
            subtotal += qty * price
            needed[pid] = needed.get(pid, 0) + qty
        for pid, qty in needed.items():
            row = self.product(pid)
            if row is None:
                raise ValueError("A product in this sale no longer exists.")
            if qty > row["stock"]:
                raise ValueError(f"Not enough stock for {row['name']}: only {row['stock']:g} left.")
        subtotal = round(subtotal, 2)
        discount = round(max(0.0, discount), 2)
        if discount > subtotal:
            raise ValueError("Discount cannot be more than the subtotal.")
        total = round(subtotal - discount, 2)
        paid = round(min(max(0.0, paid), total), 2)
        due = round(total - paid, 2)

        cur = self.db.cursor()
        try:
            cur.execute(
                "INSERT INTO sales (created_at, customer, subtotal, discount, total, paid, due) VALUES (?,?,?,?,?,?,?)",
                (self.now(), customer.strip(), subtotal, discount, total, paid, due),
            )
            sale_id = cur.lastrowid
            for pid, qty, price in lines:
                row = self.product(pid)
                cur.execute(
                    "INSERT INTO sale_items (sale_id, product_id, name, qty, price, cost) VALUES (?,?,?,?,?,?)",
                    (sale_id, pid, row["name"], qty, price, row["cost"]),
                )
                cur.execute("UPDATE products SET stock = stock - ? WHERE id = ?", (qty, pid))
                cur.execute(
                    "INSERT INTO movements (product_id, change, reason, note, created_at) VALUES (?,?,?,?,?)",
                    (pid, -qty, "Sale", f"Sale #{sale_id}", self.now()),
                )
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        return sale_id

    def sales(self, start: str, end: str):
        return self.db.execute(
            "SELECT * FROM sales WHERE substr(created_at,1,10) BETWEEN ? AND ? ORDER BY id DESC",
            (start, end),
        ).fetchall()

    def sale_items(self, sale_id: int):
        return self.db.execute("SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id", (sale_id,)).fetchall()

    def summary(self, start: str, end: str) -> dict:
        s = self.db.execute(
            """SELECT COALESCE(SUM(total),0) sales, COALESCE(SUM(paid),0) cash,
                      COALESCE(SUM(due),0) due, COUNT(*) n
               FROM sales WHERE substr(created_at,1,10) BETWEEN ? AND ?""",
            (start, end),
        ).fetchone()
        c = self.db.execute(
            """SELECT COALESCE(SUM(si.qty*si.cost),0) cogs
               FROM sale_items si JOIN sales s ON s.id = si.sale_id
               WHERE substr(s.created_at,1,10) BETWEEN ? AND ?""",
            (start, end),
        ).fetchone()
        profit = round(s["sales"] - c["cogs"], 2)
        return {
            "sales": round(s["sales"], 2),
            "cash": round(s["cash"], 2),
            "due": round(s["due"], 2),
            "cogs": round(c["cogs"], 2),
            "profit": profit,
            "count": s["n"],
        }

    def export_csv(self, path: str):
        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(["id", "name", "category", "price", "cost", "stock", "alert", "active"])
            for p in self.db.execute("SELECT * FROM products ORDER BY id"):
                w.writerow([p["id"], p["name"], p["category"], p["price"], p["cost"], p["stock"], p["alert"], p["active"]])
            w.writerow([])
            w.writerow(["sale_id", "created_at", "customer", "subtotal", "discount", "total", "paid", "due"])
            for s in self.db.execute("SELECT * FROM sales ORDER BY id"):
                w.writerow([s["id"], s["created_at"], s["customer"], s["subtotal"], s["discount"], s["total"], s["paid"], s["due"]])


def money(n: float) -> str:
    return f"{CURRENCY} {n:,.2f}"


# -------------------------------------------------------------------- GUI ---

class App(tk.Tk):
    def __init__(self, store: Store):
        super().__init__()
        self.store = store
        self.title("Print Press POS")
        self.geometry("1100x680")
        self.minsize(900, 560)
        self.cart = []  # list of dicts: pid, name, qty, price
        self.style = ttk.Style(self)
        try:
            self.style.theme_use("clam")
        except tk.TclError:
            pass
        self.style.configure("Big.TButton", font=("Segoe UI", 12, "bold"), padding=8)

        nb = ttk.Notebook(self)
        nb.pack(fill="both", expand=True, padx=8, pady=8)
        self.sell_tab = ttk.Frame(nb, padding=8)
        self.stock_tab = ttk.Frame(nb, padding=8)
        self.report_tab = ttk.Frame(nb, padding=8)
        nb.add(self.sell_tab, text="  Sell  ")
        nb.add(self.stock_tab, text="  Products & Stock  ")
        nb.add(self.report_tab, text="  Sales & Reports  ")

        self.build_sell()
        self.build_stock()
        self.build_reports()
        self.refresh_all()

    def refresh_all(self):
        self.load_products()
        self.load_stock()
        self.load_reports()

    def show_error(self, e: Exception):
        messagebox.showerror("Print Press POS", str(e), parent=self)

    # ---------- Sell tab
    def build_sell(self):
        t = self.sell_tab
        left = ttk.Frame(t)
        left.pack(side="left", fill="both", expand=True)
        right = ttk.Frame(t, width=380)
        right.pack(side="right", fill="y", padx=(12, 0))

        ttk.Label(left, text="Search product", font=("Segoe UI", 11, "bold")).pack(anchor="w")
        self.sell_search = tk.StringVar()
        ent = ttk.Entry(left, textvariable=self.sell_search, font=("Segoe UI", 12))
        ent.pack(fill="x", pady=(2, 8))
        ent.bind("<KeyRelease>", lambda e: self.load_products())

        cols = ("name", "category", "price", "stock")
        self.prod_tree = ttk.Treeview(left, columns=cols, show="headings", height=18)
        for c, title, w in [("name", "Product", 260), ("category", "Category", 130), ("price", "Price", 100), ("stock", "In stock", 90)]:
            self.prod_tree.heading(c, text=title)
            self.prod_tree.column(c, width=w, anchor="e" if c in ("price", "stock") else "w")
        self.prod_tree.pack(fill="both", expand=True)
        self.prod_tree.bind("<Double-1>", lambda e: self.add_to_cart())
        ttk.Button(left, text="Add to sale  (double-click also works)", command=self.add_to_cart, style="Big.TButton").pack(fill="x", pady=8)

        ttk.Label(right, text="Current sale", font=("Segoe UI", 11, "bold")).pack(anchor="w")
        cart_cols = ("name", "qty", "amount")
        self.cart_tree = ttk.Treeview(right, columns=cart_cols, show="headings", height=10)
        for c, title, w in [("name", "Item", 180), ("qty", "Qty", 60), ("amount", "Amount", 110)]:
            self.cart_tree.heading(c, text=title)
            self.cart_tree.column(c, width=w, anchor="e" if c != "name" else "w")
        self.cart_tree.pack(fill="x", pady=(2, 4))
        ttk.Button(right, text="Remove selected item", command=self.remove_from_cart).pack(anchor="e")

        box = ttk.Frame(right, padding=(0, 10))
        box.pack(fill="x")
        self.v_subtotal = tk.StringVar(value=money(0))
        self.v_discount = tk.StringVar(value="0")
        self.v_paid = tk.StringVar(value="")
        self.v_total = tk.StringVar(value=money(0))
        self.v_due = tk.StringVar(value=money(0))
        self.v_customer = tk.StringVar()
        rows = [
            ("Customer name (optional)", self.v_customer),
            ("Subtotal", self.v_subtotal),
            ("Discount", self.v_discount),
            ("Total", self.v_total),
            ("Cash received (empty = paid in full)", self.v_paid),
            ("Balance due (udhaar)", self.v_due),
        ]
        for i, (label, var) in enumerate(rows):
            ttk.Label(box, text=label).grid(row=i, column=0, sticky="w", pady=2)
            if var is self.v_subtotal or var is self.v_total or var is self.v_due:
                ttk.Label(box, textvariable=var, font=("Segoe UI", 11, "bold")).grid(row=i, column=1, sticky="e")
            else:
                e = ttk.Entry(box, textvariable=var, width=16, justify="right")
                e.grid(row=i, column=1, sticky="e")
                if var is self.v_discount or var is self.v_paid:
                    e.bind("<KeyRelease>", lambda ev: self.update_totals())
        self.v_discount.trace_add("write", lambda *a: self.update_totals())
        self.v_paid.trace_add("write", lambda *a: self.update_totals())
        ttk.Button(right, text="Complete sale", style="Big.TButton", command=self.complete_sale).pack(fill="x", pady=(6, 2))
        ttk.Button(right, text="Clear sale", command=self.clear_sale).pack(fill="x")

    def load_products(self):
        if not hasattr(self, "prod_tree"):
            return
        self.prod_tree.delete(*self.prod_tree.get_children())
        for p in self.store.products(self.sell_search.get()):
            tag = ("low",) if p["alert"] > 0 and p["stock"] <= p["alert"] else ()
            self.prod_tree.insert("", "end", iid=str(p["id"]), values=(p["name"], p["category"], f"{p['price']:,.2f}", f"{p['stock']:g}"), tags=tag)
        self.prod_tree.tag_configure("low", foreground="#b91c1c")

    def add_to_cart(self):
        sel = self.prod_tree.selection()
        if not sel:
            return self.show_error(ValueError("Select a product first."))
        p = self.store.product(int(sel[0]))
        if p is None:
            return
        for item in self.cart:
            if item["pid"] == p["id"]:
                item["qty"] += 1
                break
        else:
            self.cart.append({"pid": p["id"], "name": p["name"], "qty": 1.0, "price": p["price"], "stock": p["stock"]})
        self.refresh_cart()

    def remove_from_cart(self):
        sel = self.cart_tree.selection()
        if not sel:
            return
        idx = self.cart_tree.index(sel[0])
        del self.cart[idx]
        self.refresh_cart()

    def clear_sale(self):
        self.cart = []
        self.v_discount.set("0")
        self.v_paid.set("")
        self.v_customer.set("")
        self.refresh_cart()

    def refresh_cart(self):
        self.cart_tree.delete(*self.cart_tree.get_children())
        for i, item in enumerate(self.cart):
            self.cart_tree.insert("", "end", iid=str(i), values=(item["name"], f"{item['qty']:g}", f"{item['qty'] * item['price']:,.2f}"))
        self.update_totals()

    def _num(self, text: str) -> float:
        try:
            return float(text.replace(",", "").strip() or 0)
        except ValueError:
            return 0.0

    def update_totals(self):
        subtotal = sum(i["qty"] * i["price"] for i in self.cart)
        discount = min(self._num(self.v_discount.get()), subtotal)
        total = subtotal - discount
        paid_text = self.v_paid.get().strip()
        paid = total if paid_text == "" else min(self._num(paid_text), total)
        self.v_subtotal.set(money(subtotal))
        self.v_total.set(money(total))
        self.v_due.set(money(max(0.0, total - paid)))

    def complete_sale(self):
        if not self.cart:
            return self.show_error(ValueError("Add products to the sale first."))
        subtotal = sum(i["qty"] * i["price"] for i in self.cart)
        discount = self._num(self.v_discount.get())
        total = subtotal - discount
        paid_text = self.v_paid.get().strip()
        paid = total if paid_text == "" else self._num(paid_text)
        if paid_text == "" or paid >= total:
            paid = total
        if not self.v_customer.get().strip() and total - paid > 0:
            return self.show_error(ValueError("Enter the customer name for a balance (udhaar) sale."))
        lines = [(i["pid"], i["qty"], i["price"]) for i in self.cart]
        try:
            sale_id = self.store.create_sale(lines, discount, paid, self.v_customer.get())
        except ValueError as e:
            return self.show_error(e)
        except Exception as e:
            return self.show_error(RuntimeError(f"Could not save the sale: {e}"))
        self.show_receipt(sale_id)
        self.clear_sale()
        self.refresh_all()

    def show_receipt(self, sale_id: int):
        sale = self.store.db.execute("SELECT * FROM sales WHERE id = ?", (sale_id,)).fetchone()
        items = self.store.sale_items(sale_id)
        lines = [
            "PRINT PRESS",
            f"Receipt #{sale_id}    {sale['created_at']}",
            f"Customer: {sale['customer'] or 'Walk-in'}",
            "-" * 42,
        ]
        for it in items:
            lines.append(f"{it['name'][:24]:<24} {it['qty']:>4g} x {it['price']:>8,.2f}")
            lines.append(f"{'':>24} {it['qty'] * it['price']:>16,.2f}")
        lines += [
            "-" * 42,
            f"{'Subtotal':<24} {sale['subtotal']:>16,.2f}",
            f"{'Discount':<24} {sale['discount']:>16,.2f}",
            f"{'Total':<24} {sale['total']:>16,.2f}",
            f"{'Paid':<24} {sale['paid']:>16,.2f}",
            f"{'Balance due':<24} {sale['due']:>16,.2f}",
            "-" * 42,
            "Thank you!",
        ]
        text = "\n".join(lines)
        path = os.path.join(data_dir(), f"receipt-{sale_id}.txt")
        with open(path, "w", encoding="utf-8") as f:
            f.write(text + "\n")
        win = tk.Toplevel(self)
        win.title(f"Receipt #{sale_id}")
        win.geometry("460x520")
        txt = tk.Text(win, font=("Courier New", 11), wrap="none")
        txt.insert("1.0", text)
        txt.config(state="disabled")
        txt.pack(fill="both", expand=True, padx=10, pady=10)
        bar = ttk.Frame(win)
        bar.pack(fill="x", padx=10, pady=(0, 10))
        ttk.Button(bar, text="Save as text file", command=lambda: self.save_text(text)).pack(side="left")
        ttk.Button(bar, text="Close", command=win.destroy).pack(side="right")

    def save_text(self, text: str):
        path = filedialog.asksaveasfilename(defaultextension=".txt", filetypes=[("Text", "*.txt")], parent=self)
        if path:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text + "\n")

    # ---------- Products & Stock tab
    def build_stock(self):
        t = self.stock_tab
        top = ttk.Frame(t)
        top.pack(fill="x")
        ttk.Button(top, text="New product", command=self.new_product).pack(side="left")
        ttk.Button(top, text="Edit product", command=self.edit_product).pack(side="left", padx=6)
        ttk.Button(top, text="Delete product", command=self.delete_product).pack(side="left")
        ttk.Button(top, text="Add stock (restock)", command=lambda: self.stock_dialog(+1)).pack(side="left", padx=(24, 6))
        ttk.Button(top, text="Remove stock (damaged/wasted)", command=lambda: self.stock_dialog(-1)).pack(side="left")
        ttk.Button(top, text="Export all to CSV", command=self.export_csv).pack(side="right")

        self.stock_search = tk.StringVar()
        s = ttk.Entry(t, textvariable=self.stock_search)
        s.pack(fill="x", pady=8)
        s.bind("<KeyRelease>", lambda e: self.load_stock())

        cols = ("name", "category", "cost", "price", "stock", "alert", "status")
        self.stock_tree = ttk.Treeview(t, columns=cols, show="headings")
        widths = [260, 140, 90, 90, 90, 80, 110]
        titles = ["Product", "Category", "Cost", "Price", "In stock", "Alert at", "Status"]
        for c, title, w in zip(cols, titles, widths):
            self.stock_tree.heading(c, text=title)
            self.stock_tree.column(c, width=w, anchor="e" if c in ("cost", "price", "stock", "alert") else "w")
        self.stock_tree.pack(fill="both", expand=True)
        self.stock_tree.bind("<Double-1>", lambda e: self.edit_product())
        self.stock_tree.tag_configure("low", foreground="#b91c1c")

        ttk.Label(t, text="Stock history (latest first)", font=("Segoe UI", 10, "bold")).pack(anchor="w", pady=(10, 2))
        hcols = ("when", "name", "change", "reason", "note")
        self.hist_tree = ttk.Treeview(t, columns=hcols, show="headings", height=6)
        for c, title, w in [("when", "When", 150), ("name", "Product", 240), ("change", "Change", 90), ("reason", "Reason", 130), ("note", "Note", 240)]:
            self.hist_tree.heading(c, text=title)
            self.hist_tree.column(c, width=w, anchor="e" if c == "change" else "w")
        self.hist_tree.pack(fill="x")

    def load_stock(self):
        if not hasattr(self, "stock_tree"):
            return
        self.stock_tree.delete(*self.stock_tree.get_children())
        for p in self.store.products(self.stock_search.get()):
            low = p["alert"] > 0 and p["stock"] <= p["alert"]
            self.stock_tree.insert(
                "", "end", iid=str(p["id"]),
                values=(p["name"], p["category"], f"{p['cost']:,.2f}", f"{p['price']:,.2f}", f"{p['stock']:g}", f"{p['alert']:g}", "LOW STOCK" if low else "OK"),
                tags=("low",) if low else (),
            )
        self.hist_tree.delete(*self.hist_tree.get_children())
        for m in self.store.movements():
            self.hist_tree.insert("", "end", values=(m["created_at"], m["name"], f"{m['change']:+g}", m["reason"], m["note"]))

    def selected_product_id(self):
        sel = self.stock_tree.selection()
        if not sel:
            self.show_error(ValueError("Select a product in the list first."))
            return None
        return int(sel[0])

    def new_product(self):
        ProductDialog(self, self.store, None, on_saved=self.refresh_all)

    def edit_product(self):
        pid = self.selected_product_id()
        if pid is not None:
            ProductDialog(self, self.store, pid, on_saved=self.refresh_all)

    def delete_product(self):
        pid = self.selected_product_id()
        if pid is None:
            return
        p = self.store.product(pid)
        if messagebox.askyesno("Delete product", f"Hide '{p['name']}' from the lists?\n\nPast sales keep their records.", parent=self):
            self.store.deactivate_product(pid)
            self.refresh_all()

    def stock_dialog(self, direction: int):
        pid = self.selected_product_id()
        if pid is not None:
            StockDialog(self, self.store, pid, direction, on_saved=self.refresh_all)

    def export_csv(self):
        path = filedialog.asksaveasfilename(defaultextension=".csv", initialfile="print-press-export.csv", filetypes=[("CSV", "*.csv")], parent=self)
        if path:
            self.store.export_csv(path)
            messagebox.showinfo("Export", f"Saved to:\n{path}", parent=self)

    # ---------- Reports tab
    def build_reports(self):
        t = self.report_tab
        bar = ttk.Frame(t)
        bar.pack(fill="x")
        self.r_start = tk.StringVar(value=dt.date.today().replace(day=1).isoformat())
        self.r_end = tk.StringVar(value=dt.date.today().isoformat())
        ttk.Label(bar, text="From (YYYY-MM-DD)").pack(side="left")
        ttk.Entry(bar, textvariable=self.r_start, width=12).pack(side="left", padx=6)
        ttk.Label(bar, text="To").pack(side="left")
        ttk.Entry(bar, textvariable=self.r_end, width=12).pack(side="left", padx=6)
        ttk.Button(bar, text="Today", command=lambda: self.set_range("today")).pack(side="left", padx=2)
        ttk.Button(bar, text="This month", command=lambda: self.set_range("month")).pack(side="left", padx=2)
        ttk.Button(bar, text="This year", command=lambda: self.set_range("year")).pack(side="left", padx=2)
        ttk.Button(bar, text="Show", command=self.load_reports).pack(side="left", padx=8)

        self.summary_var = tk.StringVar()
        ttk.Label(t, textvariable=self.summary_var, font=("Segoe UI", 12), justify="left").pack(anchor="w", pady=14)

        ttk.Label(t, text="Sales in this period (double-click to see items)", font=("Segoe UI", 10, "bold")).pack(anchor="w")
        scols = ("id", "when", "customer", "total", "paid", "due")
        self.sales_tree = ttk.Treeview(t, columns=scols, show="headings")
        for c, title, w in [("id", "Sale #", 80), ("when", "Date & time", 170), ("customer", "Customer", 240), ("total", "Total", 110), ("paid", "Paid", 110), ("due", "Balance due", 110)]:
            self.sales_tree.heading(c, text=title)
            self.sales_tree.column(c, width=w, anchor="e" if c in ("total", "paid", "due", "id") else "w")
        self.sales_tree.pack(fill="both", expand=True, pady=6)
        self.sales_tree.bind("<Double-1>", self.show_sale_detail)

        ttk.Label(t, text="Low stock", font=("Segoe UI", 10, "bold")).pack(anchor="w")
        self.low_var = tk.StringVar()
        ttk.Label(t, textvariable=self.low_var, foreground="#b91c1c", justify="left").pack(anchor="w")

    def set_range(self, kind: str):
        today = dt.date.today()
        if kind == "today":
            s = e = today
        elif kind == "month":
            s, e = today.replace(day=1), today
        else:
            s, e = today.replace(month=1, day=1), today
        self.r_start.set(s.isoformat())
        self.r_end.set(e.isoformat())
        self.load_reports()

    def load_reports(self):
        if not hasattr(self, "sales_tree"):
            return
        try:
            dt.date.fromisoformat(self.r_start.get())
            dt.date.fromisoformat(self.r_end.get())
        except ValueError:
            return self.show_error(ValueError("Dates must look like 2026-12-31."))
        start, end = self.r_start.get(), self.r_end.get()
        s = self.store.summary(start, end)
        self.summary_var.set(
            f"Sales: {money(s['sales'])}     Cash received: {money(s['cash'])}     Balance due (udhaar): {money(s['due'])}\n"
            f"Cost of goods: {money(s['cogs'])}     Profit: {money(s['profit'])}     Number of sales: {s['count']}"
        )
        self.sales_tree.delete(*self.sales_tree.get_children())
        for row in self.store.sales(start, end):
            self.sales_tree.insert("", "end", iid=str(row["id"]), values=(row["id"], row["created_at"], row["customer"] or "Walk-in", f"{row['total']:,.2f}", f"{row['paid']:,.2f}", f"{row['due']:,.2f}"))
        low = self.store.low_stock()
        self.low_var.set("\n".join(f"{p['name']}: {p['stock']:g} left (alert at {p['alert']:g})" for p in low) or "Nothing is low.")

    def show_sale_detail(self, _event=None):
        sel = self.sales_tree.selection()
        if not sel:
            return
        sale_id = int(sel[0])
        self.show_receipt(sale_id)


class ProductDialog(tk.Toplevel):
    def __init__(self, parent, store: Store, pid, on_saved):
        super().__init__(parent)
        self.store, self.pid, self.on_saved = store, pid, on_saved
        self.title("Edit product" if pid else "New product")
        self.transient(parent)
        self.grab_set()
        existing = store.product(pid) if pid else None
        self.fields = {}
        spec = [
            ("name", "Product name *", existing["name"] if existing else ""),
            ("category", "Category", existing["category"] if existing else ""),
            ("price", "Selling price", f"{existing['price']:g}" if existing else "0"),
            ("cost", "Cost price", f"{existing['cost']:g}" if existing else "0"),
            ("stock", "Opening stock" if not existing else "Stock (change with Restock buttons)", f"{existing['stock']:g}" if existing else "0"),
            ("alert", "Low-stock alert at", f"{existing['alert']:g}" if existing else "0"),
        ]
        frm = ttk.Frame(self, padding=14)
        frm.pack(fill="both", expand=True)
        for i, (key, label, val) in enumerate(spec):
            ttk.Label(frm, text=label).grid(row=i, column=0, sticky="w", pady=4, padx=(0, 10))
            var = tk.StringVar(value=val)
            state = "disabled" if (key == "stock" and existing) else "normal"
            ttk.Entry(frm, textvariable=var, width=30, state=state).grid(row=i, column=1, pady=4)
            self.fields[key] = var
        bar = ttk.Frame(frm)
        bar.grid(row=len(spec), column=0, columnspan=2, sticky="e", pady=(12, 0))
        ttk.Button(bar, text="Cancel", command=self.destroy).pack(side="right")
        ttk.Button(bar, text="Save", command=self.save).pack(side="right", padx=6)
        self.resizable(False, False)

    def save(self):
        try:
            data = {
                "name": self.fields["name"].get(),
                "category": self.fields["category"].get(),
                "price": float(self.fields["price"].get() or 0),
                "cost": float(self.fields["cost"].get() or 0),
                "stock": float(self.fields["stock"].get() or 0),
                "alert": float(self.fields["alert"].get() or 0),
            }
        except ValueError:
            return messagebox.showerror("Print Press POS", "Prices, stock and alert must be numbers.", parent=self)
        try:
            self.store.save_product(data, self.pid)
        except ValueError as e:
            return messagebox.showerror("Print Press POS", str(e), parent=self)
        self.destroy()
        self.on_saved()


class StockDialog(tk.Toplevel):
    def __init__(self, parent, store: Store, pid, direction: int, on_saved):
        super().__init__(parent)
        self.store, self.pid, self.direction, self.on_saved = store, pid, direction, on_saved
        p = store.product(pid)
        self.title("Add stock" if direction > 0 else "Remove stock")
        self.transient(parent)
        self.grab_set()
        frm = ttk.Frame(self, padding=14)
        frm.pack(fill="both", expand=True)
        ttk.Label(frm, text=f"{p['name']}   (now: {p['stock']:g})", font=("Segoe UI", 11, "bold")).grid(row=0, column=0, columnspan=2, sticky="w", pady=(0, 10))
        ttk.Label(frm, text="Quantity").grid(row=1, column=0, sticky="w", pady=4)
        self.qty = tk.StringVar()
        ttk.Entry(frm, textvariable=self.qty, width=20).grid(row=1, column=1, sticky="w", pady=4)
        ttk.Label(frm, text="Reason").grid(row=2, column=0, sticky="w", pady=4)
        reasons = ["Restock", "Correction"] if direction > 0 else ["Damaged", "Wasted", "Correction"]
        self.reason = tk.StringVar(value=reasons[0])
        ttk.Combobox(frm, textvariable=self.reason, values=reasons, state="readonly", width=18).grid(row=2, column=1, sticky="w", pady=4)
        ttk.Label(frm, text="Note").grid(row=3, column=0, sticky="w", pady=4)
        self.note = tk.StringVar()
        ttk.Entry(frm, textvariable=self.note, width=30).grid(row=3, column=1, pady=4)
        bar = ttk.Frame(frm)
        bar.grid(row=4, column=0, columnspan=2, sticky="e", pady=(12, 0))
        ttk.Button(bar, text="Cancel", command=self.destroy).pack(side="right")
        ttk.Button(bar, text="Save", command=self.save).pack(side="right", padx=6)
        self.resizable(False, False)

    def save(self):
        try:
            q = float(self.qty.get())
        except ValueError:
            return messagebox.showerror("Print Press POS", "Enter a number for the quantity.", parent=self)
        try:
            self.store.adjust_stock(self.pid, self.direction * abs(q), self.reason.get(), self.note.get())
        except ValueError as e:
            return messagebox.showerror("Print Press POS", str(e), parent=self)
        self.destroy()
        self.on_saved()


def main():
    path = os.path.join(data_dir(), "pos.db")
    store = Store(path)
    app = App(store)
    app.mainloop()


if __name__ == "__main__":
    main()
