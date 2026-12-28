import { useState } from "react";
import { Button, Field, Input } from "../components/ui";
import { supabase } from "../cloud/supabase";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

/** Shown before the app when Supabase is set up and nobody is logged in. */
export default function Login() {
  const t = useT();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const run = async (kind: "login" | "signup") => {
    if (!supabase) return;
    if (!email.trim() || !password) {
      toast.error(t("Email aur password dono likhein."));
      return;
    }
    setBusy(true);
    setNote("");
    try {
      if (kind === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        // The session change is picked up by the app gate, which opens the app.
      } else {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (!data.session) setNote(t("Email par confirmation link bheja gaya hai. Link kholne ke baad login karein."));
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-zinc-50 p-6">
      <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-7 shadow-sm">
        <div className="mb-1 text-lg font-semibold text-zinc-900">{t("Print Press POS")}</div>
        <p className="mb-5 text-sm text-zinc-500">{t("Login karein. Aap ka data online save hota hai, aur kisi bhi device se dekha ja sakta hai.")}</p>
        <div className="space-y-4">
          <Field label={t("Email")}>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Field label={t("Password")}>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
        </div>
        <div className="mt-5 grid gap-2">
          <Button variant="primary" className="h-10" disabled={busy} onClick={() => run("login")}>
            {busy ? t("Load ho raha hai...") : t("Login")}
          </Button>
          <Button className="h-10" disabled={busy} onClick={() => run("signup")}>
            {t("Naya account banayein")}
          </Button>
        </div>
        {note && <p className="mt-4 rounded-md bg-primary-soft p-3 text-sm text-zinc-700">{note}</p>}
      </div>
    </div>
  );
}
