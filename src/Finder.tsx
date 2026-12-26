import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { api, type Meta, notify, titleOf } from "./api";
import { go } from "./App";
import { Drop } from "./Sidebar";

export type FinderMode = { kind: "search" } | { kind: "trash" } | { kind: "move"; page: Meta };
type Hit = { id: string | null; title: string; ink?: number; snippet?: string };
type Props = { mode: FinderMode; pages: Meta[]; close: () => void; patch: (id: string, body: object) => Promise<unknown>; refresh: () => Promise<void> };

const LABEL = { search: "Qidirish", trash: "Savat", move: "Qayerga ko‘chirilsin?" };

export function Finder({ mode, pages, close, patch, refresh }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [at, setAt] = useState(0);
  useEffect(() => { dialog.current!.showModal(); }, []);

  const live = pages.filter((p) => !p.trashedAt);
  useEffect(() => {
    setAt(0);
    const word = q.trim().toLowerCase();
    if (mode.kind === "search" && word) {
      let stale = false;
      const timer = setTimeout(() => api<Hit[]>("GET", `/search?q=${encodeURIComponent(q.trim())}`).then((r) => { if (!stale) setHits(r); }, (e) => notify(e.message)), 160);
      return () => { stale = true; clearTimeout(timer); };
    }
    if (mode.kind === "search") setHits([...live].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8));
    if (mode.kind === "move") {
      const inside = new Set([mode.page.id]);
      for (let size = 0; size !== inside.size;) { size = inside.size; for (const p of live) if (p.parentId && inside.has(p.parentId)) inside.add(p.id); }
      setHits([{ id: null, title: "Yuqori daraja" }, ...live.filter((p) => !inside.has(p.id))].filter((p) => p.id !== mode.page.parentId && titleOf(p).toLowerCase().includes(word)));
    }
  }, [q, mode, pages]);

  const pick = (h?: Hit) => {
    if (!h) return;
    if (mode.kind === "move") patch(mode.page.id, { parentId: h.id }); else go(`/p/${h.id}`);
    close();
  };
  const run = (job: Promise<unknown>) => job.then(refresh).catch((e) => notify(e.message));
  const gone = new Set(pages.filter((p) => p.trashedAt).map((p) => p.id));
  const trashed = pages.filter((p) => gone.has(p.id) && !(p.parentId && gone.has(p.parentId)));

  return (
    <dialog ref={dialog} className="finder" aria-label={LABEL[mode.kind]} onClose={close} onClick={(e) => e.target === dialog.current && close()}>
      <motion.div className="pane" initial={{ scale: 0.92, y: -18, borderRadius: 60 }} animate={{ scale: 1, y: 0, borderRadius: 26 }}>
        {mode.kind === "trash" ? (
          <>
            <h2>Savat</h2>
            {!trashed.length && <p className="empty">Savat bo‘sh.</p>}
            <ul>{trashed.map((p) => (
              <li key={p.id} className="gone"><Drop ink={p.ink} /><span className="name">{titleOf(p)}</span>
                <button className="quiet" onClick={() => run(api("POST", `/pages/${p.id}/restore`))}>Tiklash</button>
                <button className="quiet danger" onClick={() => confirm(`“${titleOf(p)}” va ichidagi varaqlar butunlay o‘chirilsinmi? Buni qaytarib bo‘lmaydi.`) && run(api("DELETE", `/pages/${p.id}`))}>O‘chirish</button>
              </li>))}</ul>
            <button className="quiet" onClick={close}>Yopish</button>
          </>
        ) : (
          <>
            <input autoFocus type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={mode.kind === "move" ? LABEL.move : "Nomi yoki matni bo‘yicha qidiring"}
              role="combobox" aria-label={LABEL[mode.kind]} aria-expanded="true" aria-controls="hits" aria-activedescendant={hits[at] && `hit-${at}`}
              onKeyDown={(e) => {
                const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
                if (step && hits.length) { e.preventDefault(); const n = (at + step + hits.length) % hits.length; setAt(n); document.getElementById(`hit-${n}`)?.scrollIntoView({ block: "nearest" }); }
                if (e.key === "Enter") { e.preventDefault(); pick(hits[at]); }
              }} />
            <ul id="hits" role="listbox" aria-label="Natijalar">{hits.map((h, i) => (
              <li key={h.id ?? "root"} id={`hit-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => pick(h)}>
                {i === at && <motion.span layoutId="hit" className="drop" />}
                {h.ink !== undefined && <Drop ink={h.ink} />}
                <span className="name">{titleOf(h)}{h.snippet && <small>{h.snippet}</small>}</span>
              </li>))}</ul>
            {!hits.length && <p className="empty">Hech narsa topilmadi. Boshqa so‘z bilan urinib ko‘ring.</p>}
          </>
        )}
      </motion.div>
    </dialog>
  );
}
