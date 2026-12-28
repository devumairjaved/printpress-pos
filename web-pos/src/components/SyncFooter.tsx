import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { CLOUD_ENABLED, supabase } from "../cloud/supabase";
import { onSyncChange, syncStatus, type SyncStatus } from "../cloud/sync";
import { useT } from "../lib/i18n";

/** Sidebar footer: where the data is saved right now, and the logout button when online. */
export function SyncFooter() {
  const t = useT();
  const [state, setState] = useState<SyncStatus>(syncStatus().status);
  const [email, setEmail] = useState("");

  useEffect(() => onSyncChange((s) => setState(s)), []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);

  if (!CLOUD_ENABLED) {
    return <div className="border-t border-white/15 px-5 py-4 text-xs text-white/70">{t("Offline. Data stored on this computer.")}</div>;
  }

  const text: Record<SyncStatus, string> = {
    off: t("Offline. Data stored on this computer."),
    idle: t("Online. {email}", { email }),
    saving: t("Online mein save ho raha hai..."),
    saved: t("Online save ho gaya"),
    offline: t("Internet nahi. Data is computer par save hai."),
    error: t("Online save nahi hua. Agli tabdeeli par dobara koshish hogi."),
  };

  const logout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    // Reload so the next login starts with a clean database connection.
    window.location.reload();
  };

  return (
    <div className="space-y-2 border-t border-white/15 px-5 py-4 text-xs text-white/75">
      <div>{text[state]}</div>
      <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 font-medium text-white hover:underline">
        <LogOut size={13} /> {t("Logout")}
      </button>
    </div>
  );
}
