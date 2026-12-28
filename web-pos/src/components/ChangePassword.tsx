import { useState } from "react";
import { Button, Card, Field, Input } from "./ui";
import { supabase } from "../cloud/supabase";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

/** Lets the logged-in user change their own password. */
export function ChangePassword() {
  const t = useT();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!supabase) return;
    if (password.length < 8) {
      toast.error(t("Password kam az kam 8 characters ka hona chahiye."));
      return;
    }
    if (password !== confirm) {
      toast.error(t("Dono password ek jaise nahi hain."));
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setConfirm("");
      toast.success(t("Password badal diya gaya hai."));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t("Password")}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Naya password")} hint={t("Kam az kam 8 characters")}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label={t("Naya password dobara likhein")}>
          <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </Field>
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" disabled={busy || !password} onClick={() => void save()}>
          {busy ? t("Save ho raha hai...") : t("Password badlein")}
        </Button>
      </div>
    </Card>
  );
}
