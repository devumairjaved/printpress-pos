import { NavLink, Outlet } from "react-router-dom";
import { BarChart3, Boxes, ClipboardList, LayoutDashboard, Package, Receipt, Settings, ShoppingCart, Users, Wallet } from "lucide-react";
import { cx } from "./ui";
import { getSettings } from "../lib/settings";
import { useT } from "../lib/i18n";
import { SyncFooter } from "./SyncFooter";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/pos", label: "New Order", icon: ShoppingCart },
  { to: "/orders", label: "Orders & Invoices", icon: Receipt },
  { to: "/customers", label: "Customers (Khata)", icon: Users },
  { to: "/products", label: "Products", icon: Package },
  { to: "/stock", label: "Stock", icon: Boxes },
  { to: "/finance", label: "Finance", icon: Wallet },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/settings", label: "Backups & Settings", icon: Settings },
];

export function Layout() {
  const t = useT();
  const business = getSettings().businessName;
  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col bg-gradient-to-b from-indigo-700 via-blue-700 to-blue-600 text-white shadow-xl">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/20 text-white">
            <ClipboardList size={16} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">{business}</div>
            <div className="text-xs text-white/70">{t("POS & Stock")}</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cx(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition",
                  isActive ? "bg-white text-blue-700 shadow-sm" : "text-white/85 hover:bg-white/15 hover:text-white",
                )
              }
            >
              <n.icon size={16} />
              {t(n.label)}
            </NavLink>
          ))}
        </nav>
        <SyncFooter />
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto bg-slate-50">
        <div className="mx-auto max-w-7xl px-8 py-7">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
