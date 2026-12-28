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
            raise ValueError("Product ka naam likhna zaroori hai.")
        if data["price"] < 0 or data["cost"] < 0:
            raise ValueError("Qeemat minus mein nahi ho sakti.")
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
            raise ValueError("Product nahi mila.")
        if change == 0:
            raise ValueError("Quantity likhein.")
        if row["stock"] + change < 0:
            raise ValueError(f"{-change:g} nikal nahi sakte. Stock mein sirf {row['stock']:g} hai.")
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
            raise ValueError("Kam se kam aik product add karein.")
        subtotal = 0.0
        needed = {}
        for pid, qty, price in lines:
            if qty <= 0:
                raise ValueError("Quantity zero se zyada honi chahiye.")
            if price < 0:
                raise ValueError("Qeemat minus mein nahi ho sakti.")
            subtotal += qty * price
            needed[pid] = needed.get(pid, 0) + qty
        for pid, qty in needed.items():
            row = self.product(pid)
            if row is None:
                raise ValueError("Is sale ka aik product ab maujood nahi hai.")
            if qty > row["stock"]:
                raise ValueError(f"{row['name']} ka stock kam hai: sirf {row['stock']:g} bacha hai.")
        subtotal = round(subtotal, 2)
        discount = round(max(0.0, discount), 2)
        if discount > subtotal:
            raise ValueError("Discount subtotal se zyada nahi ho sakta.")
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
# Colours and type follow the BoardUI theme (neutral greys, blue accent,
# Inter-style sizes). Windows uses Segoe UI and Mac uses Helvetica Neue.

class C:
    bg = "#ffffff"        # background/full, cards
    side = "#f7f7f7"      # neutral-100, sidebar and table headers
    border = "#ebebeb"    # border/button/default, separators
    hover = "#f0f0f0"
    text = "#0a0a0a"      # text/primary
    muted = "#737373"     # text/secondary
    faint = "#a3a3a3"     # text/tertiary
    accent = "#2b7fff"    # accent-500
    accent_hover = "#155dfc"  # accent-600
    accent_active = "#1447e6" # accent-700
    tint = "#eff6ff"      # accent-50, selected rows and nav
    danger = "#fb2c36"    # text/error/primary


if sys.platform == "win32":
    FAMILY, MONO = "Segoe UI", "Consolas"
elif sys.platform == "darwin":
    FAMILY, MONO = "Helvetica Neue", "Menlo"
else:
    FAMILY, MONO = "Helvetica", "Courier"

F_BODY = (FAMILY, 10)
F_BOLD = (FAMILY, 10, "bold")
F_CAP = (FAMILY, 9)
F_CAP_BOLD = (FAMILY, 9, "bold")
F_HEAD = (FAMILY, 12, "bold")
F_TITLE = (FAMILY, 16, "bold")
F_KPI = (FAMILY, 17, "bold")
F_MONO = (MONO, 10)

NAV = [("sell", "Sell"), ("stock", "Products & Stock"), ("reports", "Sales & Reports")]


def card(parent, **pack_opts) -> tk.Frame:
    """White card with a 1px hairline border. Returns the inner frame to fill."""
    outer = tk.Frame(parent, bg=C.border)
    outer.pack(**pack_opts)
    inner = tk.Frame(outer, bg=C.bg)
    inner.pack(fill="both", expand=True, padx=1, pady=1)
    return inner


def apply_styles(root: tk.Tk):
    s = ttk.Style(root)
    try:
        s.theme_use("clam")
    except tk.TclError:
        pass
    s.configure(".", background=C.bg, foreground=C.text, font=F_BODY)
    s.configure("TFrame", background=C.bg)
    s.configure("TLabel", background=C.bg, foreground=C.text, font=F_BODY)
    s.configure("Heading.TLabel", background=C.bg, foreground=C.text, font=F_HEAD)
    s.configure("Title.TLabel", background=C.bg, foreground=C.text, font=F_TITLE)
    s.configure("Caption.TLabel", background=C.bg, foreground=C.muted, font=F_CAP)
    s.configure("Value.TLabel", background=C.bg, foreground=C.text, font=F_BOLD)
    s.configure("Kpi.TLabel", background=C.bg, foreground=C.text, font=F_KPI)
    s.configure("Danger.TLabel", background=C.bg, foreground=C.danger, font=F_BODY)

    s.configure("TButton", background=C.bg, foreground=C.text, bordercolor=C.border,
                lightcolor=C.bg, darkcolor=C.bg, focuscolor=C.bg, font=F_BODY,
                padding=(14, 7), relief="flat")
    s.map("TButton",
          background=[("pressed", C.border), ("active", C.hover)],
          bordercolor=[("active", C.faint)])
    s.configure("Primary.TButton", background=C.accent, foreground="#ffffff",
                bordercolor=C.accent, lightcolor=C.accent, darkcolor=C.accent, font=F_BOLD,
                padding=(14, 8))
    s.map("Primary.TButton",
          background=[("pressed", C.accent_active), ("active", C.accent_hover)],
          bordercolor=[("pressed", C.accent_active), ("active", C.accent_hover)],
          lightcolor=[("pressed", C.accent_active), ("active", C.accent_hover)],
          darkcolor=[("pressed", C.accent_active), ("active", C.accent_hover)])

    s.configure("TEntry", fieldbackground=C.bg, foreground=C.text, bordercolor=C.border,
                lightcolor=C.border, darkcolor=C.border, insertcolor=C.text, padding=6)
    s.map("TEntry", bordercolor=[("focus", C.accent)], lightcolor=[("focus", C.accent)],
          darkcolor=[("focus", C.accent)])
    s.configure("TCombobox", fieldbackground=C.bg, foreground=C.text, bordercolor=C.border,
                lightcolor=C.border, darkcolor=C.border, arrowcolor=C.muted, padding=5)
    s.map("TCombobox", fieldbackground=[("readonly", C.bg)], selectbackground=[("readonly", C.bg)],
          selectforeground=[("readonly", C.text)], bordercolor=[("focus", C.accent)])

    s.configure("Treeview", background=C.bg, fieldbackground=C.bg, foreground=C.text,
                bordercolor=C.border, rowheight=32, font=F_BODY, borderwidth=0)
    s.map("Treeview", background=[("selected", C.tint)], foreground=[("selected", C.text)])
    s.configure("Treeview.Heading", background=C.side, foreground=C.muted, font=F_CAP_BOLD,
                bordercolor=C.border, lightcolor=C.side, darkcolor=C.side, relief="flat", padding=(8, 7))
    s.map("Treeview.Heading", background=[("active", C.border)])

    s.configure("TSeparator", background=C.border)


class App(tk.Tk):
    def __init__(self, store: Store):
        super().__init__()
        self.store = store
        self.title("Print Press POS")
        self.geometry("1180x720")
        self.minsize(980, 620)
        self.configure(bg=C.bg)
        self.cart = []  # list of dicts: pid, name, qty, price
        apply_styles(self)

        self.build_shell()
        self.pages = {}
        for key, page in [("sell", self.build_sell), ("stock", self.build_stock), ("reports", self.build_reports)]:
            frame = ttk.Frame(self.content)
            self.pages[key] = frame
            page(frame)
        self.show("sell")
        self.refresh_all()

    # ---------- shell: sidebar + pages
    def build_shell(self):
        side = tk.Frame(self, bg=C.side, width=220)
        side.pack(side="left", fill="y")
        side.pack_propagate(False)
        tk.Label(side, text="Print Press", bg=C.side, fg=C.text, font=F_HEAD, anchor="w").pack(fill="x", padx=20, pady=(24, 0))
        tk.Label(side, text="Stock & Sales", bg=C.side, fg=C.muted, font=F_CAP, anchor="w").pack(fill="x", padx=20, pady=(2, 20))
        self.nav_labels = {}
        for key, label in NAV:
            lbl = tk.Label(side, text=label, anchor="w", font=F_BODY, padx=14, pady=9, cursor="hand2")
            lbl.pack(fill="x", padx=10, pady=2)
            lbl.bind("<Button-1>", lambda e, k=key: self.show(k))
            self.nav_labels[key] = lbl
        tk.Frame(self, bg=C.border, width=1).pack(side="left", fill="y")
        self.content = tk.Frame(self, bg=C.bg)
        self.content.pack(side="left", fill="both", expand=True, padx=28, pady=24)

    def show(self, key: str):
        for frame in self.pages.values():
            frame.pack_forget()
        self.pages[key].pack(fill="both", expand=True)
        for k, lbl in self.nav_labels.items():
            active = k == key
            lbl.configure(bg=C.tint if active else C.side,
                          fg=C.accent_hover if active else C.text,
                          font=F_BOLD if active else F_BODY)

    def page_header(self, page, title: str, caption: str):
        ttk.Label(page, text=title, style="Title.TLabel").pack(anchor="w")
        ttk.Label(page, text=caption, style="Caption.TLabel").pack(anchor="w", pady=(2, 0))

    def refresh_all(self):
        self.load_products()
        self.load_stock()
        self.load_reports()

    def show_error(self, e: Exception):
        messagebox.showerror("Print Press POS", str(e), parent=self)

    # ---------- Sell page
    def build_sell(self, page):
        self.page_header(page, "Sell", "Search for products, add them to the sale, then complete it.")
        body = ttk.Frame(page)
        body.pack(fill="both", expand=True, pady=(18, 0))

        right = card(body, side="right", fill="y", padx=(18, 0))
        left = card(body, side="left", fill="both", expand=True)

        # left: product list
        lf = ttk.Frame(left, padding=18)
        lf.pack(fill="both", expand=True)
        ttk.Label(lf, text="Products", style="Heading.TLabel").pack(anchor="w")
        self.sell_search = tk.StringVar()
        ent = ttk.Entry(lf, textvariable=self.sell_search, font=F_BODY)
        ent.pack(fill="x", pady=(10, 12))
        ent.bind("<KeyRelease>", lambda e: self.load_products())
        cols = ("name", "category", "price", "stock")
        self.prod_tree = ttk.Treeview(lf, columns=cols, show="headings", height=14)
        for c, title, w in [("name", "Product", 260), ("category", "Category", 140), ("price", "Price", 100), ("stock", "In stock", 90)]:
            self.prod_tree.heading(c, text=title)
            self.prod_tree.column(c, width=w, anchor="e" if c in ("price", "stock") else "w")
        self.prod_tree.pack(fill="both", expand=True)
        self.prod_tree.bind("<Double-1>", lambda e: self.add_to_cart())
        self.prod_tree.tag_configure("low", foreground=C.danger)
        bar = ttk.Frame(lf)
        bar.pack(fill="x", pady=(12, 0))
        ttk.Label(bar, text="Product par double-click karein ya Add to sale dabayein.", style="Caption.TLabel").pack(side="left")
        ttk.Button(bar, text="Add to sale", style="Primary.TButton", command=self.add_to_cart).pack(side="right")

        # right: current sale
        rf = ttk.Frame(right, padding=18)
        rf.pack(fill="both", expand=True)
        ttk.Label(rf, text="Current sale", style="Heading.TLabel").pack(anchor="w")
        cart_cols = ("name", "qty", "amount")
        self.cart_tree = ttk.Treeview(rf, columns=cart_cols, show="headings", height=7)
        for c, title, w in [("name", "Item", 180), ("qty", "Qty", 55), ("amount", "Amount", 105)]:
            self.cart_tree.heading(c, text=title)
            self.cart_tree.column(c, width=w, anchor="e" if c != "name" else "w")
        self.cart_tree.pack(fill="x", pady=(10, 6))
        ttk.Button(rf, text="Remove selected item", command=self.remove_from_cart).pack(anchor="e")

        grid = ttk.Frame(rf)
        grid.pack(fill="x", pady=(16, 0))
        grid.columnconfigure(0, weight=1)
        self.v_customer = tk.StringVar()
        self.v_discount = tk.StringVar(value="0")
        self.v_paid = tk.StringVar(value="")
        self.v_subtotal = tk.StringVar(value=money(0))
        self.v_total = tk.StringVar(value=money(0))
        self.v_due = tk.StringVar(value=money(0))

        ttk.Label(grid, text="Customer name (optional)", style="Caption.TLabel").grid(row=0, column=0, columnspan=2, sticky="w")
        ttk.Entry(grid, textvariable=self.v_customer, font=F_BODY).grid(row=1, column=0, columnspan=2, sticky="ew", pady=(3, 12))
        ttk.Label(grid, text="Subtotal").grid(row=2, column=0, sticky="w", pady=3)
        ttk.Label(grid, textvariable=self.v_subtotal).grid(row=2, column=1, sticky="e")
        ttk.Label(grid, text="Discount").grid(row=3, column=0, sticky="w", pady=3)
        disc = ttk.Entry(grid, textvariable=self.v_discount, width=14, justify="right")
        disc.grid(row=3, column=1, sticky="e")
        ttk.Label(grid, text="Total", style="Heading.TLabel").grid(row=4, column=0, sticky="w", pady=(10, 3))
        ttk.Label(grid, textvariable=self.v_total, style="Heading.TLabel").grid(row=4, column=1, sticky="e", pady=(10, 3))
        ttk.Label(grid, text="Cash received (empty = paid in full)", style="Caption.TLabel").grid(row=5, column=0, columnspan=2, sticky="w", pady=(8, 0))
        ttk.Entry(grid, textvariable=self.v_paid, font=F_BODY, justify="right").grid(row=6, column=0, columnspan=2, sticky="ew", pady=(3, 8))
        ttk.Label(grid, text="Balance due (udhaar)").grid(row=7, column=0, sticky="w")
        ttk.Label(grid, textvariable=self.v_due, style="Value.TLabel").grid(row=7, column=1, sticky="e")
        self.v_discount.trace_add("write", lambda *a: self.update_totals())
        self.v_paid.trace_add("write", lambda *a: self.update_totals())

        ttk.Button(rf, text="Complete sale", style="Primary.TButton", command=self.complete_sale).pack(fill="x", pady=(18, 6))
        ttk.Button(rf, text="Clear sale", command=self.clear_sale).pack(fill="x")

    def load_products(self):
        if not hasattr(self, "prod_tree"):
            return
        self.prod_tree.delete(*self.prod_tree.get_children())
        for p in self.store.products(self.sell_search.get()):
            tag = ("low",) if p["alert"] > 0 and p["stock"] <= p["alert"] else ()
            self.prod_tree.insert("", "end", iid=str(p["id"]), values=(p["name"], p["category"], f"{p['price']:,.2f}", f"{p['stock']:g}"), tags=tag)

    def add_to_cart(self):
        sel = self.prod_tree.selection()
        if not sel:
            return self.show_error(ValueError("Pehle product select karein."))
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
            return self.show_error(ValueError("Pehle sale mein products add karein."))
        subtotal = sum(i["qty"] * i["price"] for i in self.cart)
        discount = self._num(self.v_discount.get())
        total = subtotal - discount
        paid_text = self.v_paid.get().strip()
        paid = total if paid_text == "" else self._num(paid_text)
        if paid_text == "" or paid >= total:
            paid = total
        if not self.v_customer.get().strip() and total - paid > 0:
            return self.show_error(ValueError("Udhaar sale ke liye customer ka naam likhein."))
        lines = [(i["pid"], i["qty"], i["price"]) for i in self.cart]
        try:
            sale_id = self.store.create_sale(lines, discount, paid, self.v_customer.get())
        except ValueError as e:
            return self.show_error(e)
        except Exception as e:
            return self.show_error(RuntimeError(f"Sale save nahi ho saki: {e}"))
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
            "Shukriya! Phir aayein.",
        ]
        text = "\n".join(lines)
        path = os.path.join(data_dir(), f"receipt-{sale_id}.txt")
        with open(path, "w", encoding="utf-8") as f:
            f.write(text + "\n")
        win = tk.Toplevel(self, bg=C.bg)
        win.title(f"Receipt #{sale_id}")
        win.geometry("460x540")
        win.transient(self)
        box = tk.Frame(win, bg=C.border)
        box.pack(fill="both", expand=True, padx=20, pady=(20, 12))
        txt = tk.Text(box, font=F_MONO, wrap="none", bg=C.bg, fg=C.text, relief="flat", bd=0,
                      padx=16, pady=14, highlightthickness=0)
        txt.insert("1.0", text)
        txt.config(state="disabled")
        txt.pack(fill="both", expand=True, padx=1, pady=1)
        bar = ttk.Frame(win)
        bar.pack(fill="x", padx=20, pady=(0, 18))
        ttk.Button(bar, text="Save as text file", command=lambda: self.save_text(text)).pack(side="left")
        ttk.Button(bar, text="Close", style="Primary.TButton", command=win.destroy).pack(side="right")

    def save_text(self, text: str):
        path = filedialog.asksaveasfilename(defaultextension=".txt", filetypes=[("Text", "*.txt")], parent=self)
        if path:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text + "\n")

    # ---------- Products & Stock page
    def build_stock(self, page):
        self.page_header(page, "Products & Stock", "Add products, change prices, and keep stock correct.")
        top = ttk.Frame(page)
        top.pack(fill="x", pady=(18, 0))
        ttk.Button(top, text="New product", style="Primary.TButton", command=self.new_product).pack(side="left")
        ttk.Button(top, text="Edit", command=self.edit_product).pack(side="left", padx=(8, 0))
        ttk.Button(top, text="Delete", command=self.delete_product).pack(side="left", padx=(8, 0))
        ttk.Button(top, text="Add stock", command=lambda: self.stock_dialog(+1)).pack(side="left", padx=(24, 0))
        ttk.Button(top, text="Remove stock", command=lambda: self.stock_dialog(-1)).pack(side="left", padx=(8, 0))
        ttk.Button(top, text="Export CSV", command=self.export_csv).pack(side="right")

        # history card at the bottom, products card fills the rest
        hist = card(page, side="bottom", fill="x", pady=(16, 0))
        hf = ttk.Frame(hist, padding=(18, 14))
        hf.pack(fill="both")
        ttk.Label(hf, text="Stock ki history (naye pehle)", style="Heading.TLabel").pack(anchor="w")
        hcols = ("when", "name", "change", "reason", "note")
        self.hist_tree = ttk.Treeview(hf, columns=hcols, show="headings", height=5)
        for c, title, w in [("when", "When", 160), ("name", "Product", 240), ("change", "Change", 90), ("reason", "Reason", 130), ("note", "Note", 240)]:
            self.hist_tree.heading(c, text=title)
            self.hist_tree.column(c, width=w, anchor="e" if c == "change" else "w")
        self.hist_tree.pack(fill="x", pady=(8, 0))

        products = card(page, fill="both", expand=True, pady=(16, 0))
        pf = ttk.Frame(products, padding=18)
        pf.pack(fill="both", expand=True)
        self.stock_search = tk.StringVar()
        s = ttk.Entry(pf, textvariable=self.stock_search, font=F_BODY)
        s.pack(fill="x")
        s.bind("<KeyRelease>", lambda e: self.load_stock())
        cols = ("name", "category", "cost", "price", "stock", "alert", "status")
        self.stock_tree = ttk.Treeview(pf, columns=cols, show="headings")
        widths = [250, 140, 90, 90, 90, 80, 110]
        titles = ["Product", "Category", "Cost", "Price", "In stock", "Alert at", "Status"]
        for c, title, w in zip(cols, titles, widths):
            self.stock_tree.heading(c, text=title)
            self.stock_tree.column(c, width=w, anchor="e" if c in ("cost", "price", "stock", "alert") else "w")
        self.stock_tree.pack(fill="both", expand=True, pady=(10, 0))
        self.stock_tree.bind("<Double-1>", lambda e: self.edit_product())
        self.stock_tree.tag_configure("low", foreground=C.danger)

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
            self.show_error(ValueError("Pehle list se product select karein."))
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
        if messagebox.askyesno("Product delete karein", f"'{p['name']}' ko list se hata dein?\n\nPurani sales ka record rahega.", parent=self):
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
            messagebox.showinfo("Export", f"Save ho gaya:\n{path}", parent=self)

    # ---------- Sales & Reports page
    def build_reports(self, page):
        self.page_header(page, "Sales & Reports", "See sales, cash received, balances and profit for any period.")
        bar = ttk.Frame(page)
        bar.pack(fill="x", pady=(18, 0))
        self.r_start = tk.StringVar(value=dt.date.today().replace(day=1).isoformat())
        self.r_end = tk.StringVar(value=dt.date.today().isoformat())
        ttk.Label(bar, text="From").pack(side="left")
        ttk.Entry(bar, textvariable=self.r_start, width=12).pack(side="left", padx=(8, 16))
        ttk.Label(bar, text="To").pack(side="left")
        ttk.Entry(bar, textvariable=self.r_end, width=12).pack(side="left", padx=8)
        ttk.Button(bar, text="Show", style="Primary.TButton", command=self.load_reports).pack(side="left", padx=(8, 16))
        ttk.Button(bar, text="Today", command=lambda: self.set_range("today")).pack(side="left", padx=2)
        ttk.Button(bar, text="This month", command=lambda: self.set_range("month")).pack(side="left", padx=2)
        ttk.Button(bar, text="This year", command=lambda: self.set_range("year")).pack(side="left", padx=2)

        # KPI cards
        kpis = ttk.Frame(page)
        kpis.pack(fill="x", pady=(18, 0))
        self.kpi_vars = {}
        items = [("sales", "Sales"), ("cash", "Cash received"), ("due", "Balance due (udhaar)"),
                 ("cogs", "Cost of goods"), ("profit", "Profit"), ("count", "Number of sales")]
        for i, (key, label) in enumerate(items):
            c = card(kpis, side="left", fill="x", expand=True, padx=(0 if i % 3 == 0 else 12, 0), pady=(0 if i < 3 else 12, 0))
            cf = ttk.Frame(c, padding=(16, 12))
            cf.pack(fill="both", expand=True)
            ttk.Label(cf, text=label, style="Caption.TLabel").pack(anchor="w")
            var = tk.StringVar(value="-")
            self.kpi_vars[key] = var
            ttk.Label(cf, textvariable=var, style="Kpi.TLabel").pack(anchor="w", pady=(4, 0))
        # three cards per row: put each row in its own frame
        self._arrange_kpis(kpis)

        body = ttk.Frame(page)
        body.pack(fill="both", expand=True, pady=(18, 0))
        low_card = card(body, side="right", fill="y", padx=(18, 0))
        sales_card = card(body, side="left", fill="both", expand=True)

        sf = ttk.Frame(sales_card, padding=18)
        sf.pack(fill="both", expand=True)
        ttk.Label(sf, text="Is muddat ki sales (receipt dekhne ke liye double-click karein)", style="Heading.TLabel").pack(anchor="w")
        scols = ("id", "when", "customer", "total", "paid", "due")
        self.sales_tree = ttk.Treeview(sf, columns=scols, show="headings")
        for c, title, w in [("id", "Sale #", 70), ("when", "Date & time", 160), ("customer", "Customer", 220), ("total", "Total", 100), ("paid", "Paid", 100), ("due", "Balance due", 100)]:
            self.sales_tree.heading(c, text=title)
            self.sales_tree.column(c, width=w, anchor="e" if c in ("total", "paid", "due", "id") else "w")
        self.sales_tree.pack(fill="both", expand=True, pady=(10, 0))
        self.sales_tree.bind("<Double-1>", self.show_sale_detail)

        lf = ttk.Frame(low_card, padding=18)
        lf.pack(fill="both", expand=True)
        ttk.Label(lf, text="Kam stock", style="Heading.TLabel").pack(anchor="w")
        self.low_var = tk.StringVar()
        self.low_label = ttk.Label(lf, textvariable=self.low_var, style="Danger.TLabel", justify="left", wraplength=240)
        self.low_label.pack(anchor="w", pady=(10, 0))

    def _arrange_kpis(self, kpis):
        """Lay the six KPI cards out as two rows of three."""
        for child in kpis.winfo_children():
            child.pack_forget()
        for i, child in enumerate(kpis.winfo_children()):
            child.grid(row=i // 3, column=i % 3, sticky="nsew", padx=(0, 12) if i % 3 != 2 else 0, pady=(0, 12) if i < 3 else 0)
        for col in range(3):
            kpis.columnconfigure(col, weight=1, uniform="kpi")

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
            return self.show_error(ValueError("Tareekh is tarah likhein: 2026-12-31."))
        start, end = self.r_start.get(), self.r_end.get()
        s = self.store.summary(start, end)
        self.kpi_vars["sales"].set(money(s["sales"]))
        self.kpi_vars["cash"].set(money(s["cash"]))
        self.kpi_vars["due"].set(money(s["due"]))
        self.kpi_vars["cogs"].set(money(s["cogs"]))
        self.kpi_vars["profit"].set(money(s["profit"]))
        self.kpi_vars["count"].set(str(s["count"]))
        self.sales_tree.delete(*self.sales_tree.get_children())
        for row in self.store.sales(start, end):
            self.sales_tree.insert("", "end", iid=str(row["id"]), values=(row["id"], row["created_at"], row["customer"] or "Walk-in", f"{row['total']:,.2f}", f"{row['paid']:,.2f}", f"{row['due']:,.2f}"))
        low = self.store.low_stock()
        self.low_var.set("\n".join(f"{p['name']}: {p['stock']:g} bache hain (alert {p['alert']:g} par)" for p in low) or "Sab stock theek hai.")
        self.low_label.configure(style="Danger.TLabel" if low else "Caption.TLabel")

    def show_sale_detail(self, _event=None):
        sel = self.sales_tree.selection()
        if not sel:
            return
        self.show_receipt(int(sel[0]))


class ProductDialog(tk.Toplevel):
    def __init__(self, parent, store: Store, pid, on_saved):
        super().__init__(parent, bg=C.bg)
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
            ("stock", "Opening stock" if not existing else "Stock (change with Add / Remove stock)", f"{existing['stock']:g}" if existing else "0"),
            ("alert", "Low-stock alert at", f"{existing['alert']:g}" if existing else "0"),
        ]
        frm = ttk.Frame(self, padding=22)
        frm.pack(fill="both", expand=True)
        ttk.Label(frm, text=self.title(), style="Heading.TLabel").grid(row=0, column=0, columnspan=2, sticky="w", pady=(0, 12))
        for i, (key, label, val) in enumerate(spec, start=1):
            ttk.Label(frm, text=label).grid(row=i, column=0, sticky="w", pady=5, padx=(0, 14))
            var = tk.StringVar(value=val)
            state = "disabled" if (key == "stock" and existing) else "normal"
            ttk.Entry(frm, textvariable=var, width=30, state=state).grid(row=i, column=1, pady=5)
            self.fields[key] = var
        bar = ttk.Frame(frm)
        bar.grid(row=len(spec) + 1, column=0, columnspan=2, sticky="e", pady=(16, 0))
        ttk.Button(bar, text="Cancel", command=self.destroy).pack(side="right")
        ttk.Button(bar, text="Save", style="Primary.TButton", command=self.save).pack(side="right", padx=(0, 8))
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
            return messagebox.showerror("Print Press POS", "Qeemat, stock aur alert sirf numbers mein likhein.", parent=self)
        try:
            self.store.save_product(data, self.pid)
        except ValueError as e:
            return messagebox.showerror("Print Press POS", str(e), parent=self)
        self.destroy()
        self.on_saved()


class StockDialog(tk.Toplevel):
    def __init__(self, parent, store: Store, pid, direction: int, on_saved):
        super().__init__(parent, bg=C.bg)
        self.store, self.pid, self.direction, self.on_saved = store, pid, direction, on_saved
        p = store.product(pid)
        self.title("Add stock" if direction > 0 else "Remove stock")
        self.transient(parent)
        self.grab_set()
        frm = ttk.Frame(self, padding=22)
        frm.pack(fill="both", expand=True)
        ttk.Label(frm, text=self.title(), style="Heading.TLabel").grid(row=0, column=0, columnspan=2, sticky="w")
        ttk.Label(frm, text=f"{p['name']}   (now: {p['stock']:g})", style="Caption.TLabel").grid(row=1, column=0, columnspan=2, sticky="w", pady=(2, 14))
        ttk.Label(frm, text="Quantity").grid(row=2, column=0, sticky="w", pady=5, padx=(0, 14))
        self.qty = tk.StringVar()
        ttk.Entry(frm, textvariable=self.qty, width=20).grid(row=2, column=1, sticky="w", pady=5)
        ttk.Label(frm, text="Reason").grid(row=3, column=0, sticky="w", pady=5)
        reasons = ["Restock", "Correction"] if direction > 0 else ["Damaged", "Wasted", "Correction"]
        self.reason = tk.StringVar(value=reasons[0])
        ttk.Combobox(frm, textvariable=self.reason, values=reasons, state="readonly", width=18).grid(row=3, column=1, sticky="w", pady=5)
        ttk.Label(frm, text="Note").grid(row=4, column=0, sticky="w", pady=5)
        self.note = tk.StringVar()
        ttk.Entry(frm, textvariable=self.note, width=30).grid(row=4, column=1, sticky="w", pady=5)
        bar = ttk.Frame(frm)
        bar.grid(row=5, column=0, columnspan=2, sticky="e", pady=(16, 0))
        ttk.Button(bar, text="Cancel", command=self.destroy).pack(side="right")
        ttk.Button(bar, text="Save", style="Primary.TButton", command=self.save).pack(side="right", padx=(0, 8))
        self.resizable(False, False)

    def save(self):
        try:
            q = float(self.qty.get())
        except ValueError:
            return messagebox.showerror("Print Press POS", "Quantity ke liye number likhein.", parent=self)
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
