import { useEffect, useState } from "react";
import { KeyRound, LogOut } from "lucide-react";
import { CLOUD_ENABLED, supabase } from "../cloud/supabase";
import { onSyncChange, syncStatus, type SyncStatus } from "../cloud/sync";
import { useT } from "../lib/i18n";
import { Modal } from "./ui";
import { ChangePassword } from "./ChangePassword";

/** Sidebar footer: where the data is saved right now, and the logout button when online. */
export function SyncFooter() {
  const t = useT();
  const [state, setState] = useState<SyncStatus>(syncStatus().status);
  const [email, setEmail] = useState("");
  const [passwordOpen, setPasswordOpen] = useState(false);

  useEffect(() => onSyncChange((s) => setState(s)), []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);

  if (!CLOUD_ENABLED) {
    return <div className="border-t border-zinc-100 px-5 py-4 text-xs text-zinc-400">{t("Offline. Data stored on this computer.")}</div>;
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
    <div className="space-y-2 border-t border-zinc-100 px-5 py-4 text-xs text-zinc-500">
      <div>{text[state]}</div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setPasswordOpen(true)} className="inline-flex items-center gap-1.5 text-zinc-600 hover:text-zinc-900">
          <KeyRound size={13} /> {t("Password badlein")}
        </button>
        <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 text-zinc-600 hover:text-zinc-900">
          <LogOut size={13} /> {t("Logout")}
        </button>
      </div>
      {passwordOpen && (
        <Modal open title={t("Password")} onClose={() => setPasswordOpen(false)}>
          <ChangePassword />
        </Modal>
      )}
    </div>
  );
}
