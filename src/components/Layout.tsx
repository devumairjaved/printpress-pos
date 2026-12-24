import { NavLink, Outlet } from "react-router-dom";
import { BarChart3, Boxes, ClipboardList, LayoutDashboard, Package, Receipt, Settings, ShoppingCart, Users, Wallet } from "lucide-react";
import { cx } from "./ui";
import { getSettings } from "../lib/settings";
import { useT } from "../lib/i18n";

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
      <aside className="flex w-60 shrink-0 flex-col border-e border-zinc-200 bg-white">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-fg">
            <ClipboardList size={16} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-zinc-900">{business}</div>
            <div className="text-xs text-zinc-400">{t("POS & Stock")}</div>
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
                  isActive ? "bg-primary-soft text-primary" : "text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900",
                )
              }
            >
              <n.icon size={16} />
              {t(n.label)}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-zinc-100 px-5 py-4 text-xs text-zinc-400">{t("Offline. Data stored on this computer.")}</div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-7xl px-8 py-7">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
