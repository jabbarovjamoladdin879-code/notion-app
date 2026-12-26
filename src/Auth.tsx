import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { api, type Me } from "./api";
import { setMarble } from "./marble";

export function Auth({ onDone }: { onDone: (me: Me) => void }) {
  const [join, setJoin] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setMarble(join ? "yangi" : "varaq", join ? 1 : 0, true), [join]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      onDone(await api<Me>("POST", join ? "/register" : "/login", Object.fromEntries(new FormData(e.currentTarget))));
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  return (
    <main className="gate">
      <motion.section className="slab hello" data-glass initial={{ y: 40 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 90, damping: 16 }}>
        <p className="brand"><img src="/favicon.svg" alt="" width="28" height="28" /> Varaq</p>
        <h1>Fikringizga toza varaq</h1>
        <p>Qaydlar, rejalar va hujjatlar bitta joyda. Har bir sahifa suvda oqqan bo‘yoqdan o‘z naqshini oladi, xuddi eski abri qog‘ozdek.</p>
      </motion.section>
      <motion.form className="slab" data-glass onSubmit={submit} initial={{ y: 80 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 90, damping: 16, delay: 0.06 }}>
        <div className="switch" role="group" aria-label="Kirish yoki yangi hisob">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" aria-pressed={join === v} onClick={() => { setJoin(v); setError(""); }}>
              {join === v && <motion.span layoutId="drop" className="drop" />}
              <span>{v ? "Yangi hisob" : "Kirish"}</span>
            </button>
          ))}
        </div>
        {join && <label>Ismingiz<input name="name" required maxLength={80} autoComplete="name" /></label>}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Parol<input name="password" type="password" required minLength={8} maxLength={200} autoComplete={join ? "new-password" : "current-password"} aria-describedby="hint" /></label>
        <p id="hint" className="hint">Kamida 8 ta belgi</p>
        <p role="alert" className="error">{error}</p>
        <button className="primary" disabled={busy}>{busy ? "Kutib turing…" : join ? "Hisob ochish" : "Kirish"}</button>
      </motion.form>
    </main>
  );
}
