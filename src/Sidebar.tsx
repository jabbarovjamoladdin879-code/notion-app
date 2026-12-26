import { ChevronRight, LogOut, Moon, Plus, Search, Sun, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { type Me, type Meta, titleOf } from "./api";
import { link } from "./App";
import type { FinderMode } from "./Finder";
import { INKS } from "./marble";

export const Drop = ({ ink }: { ink: number }) => (
  <span className="ink" aria-hidden="true" style={{ "--a": INKS[ink].c[0], "--b": INKS[ink].c[1] } as React.CSSProperties} />
);

type Props = {
  me: Me; pages: Meta[]; current?: string; open: boolean;
  create: (parentId: string | null) => void; find: (m: FinderMode) => void; signOut: () => void;
};

export function Sidebar({ me, pages, current, open, create, find, signOut }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem("open") ?? "[]")));
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  const expand = (ids: string[], on: boolean) => setExpanded((old) => {
    const next = new Set(old);
    for (const id of ids) on ? next.add(id) : next.delete(id);
    localStorage.setItem("open", JSON.stringify([...next]));
    return next;
  });
  // Ochilgan sahifa daraxtda ko‘rinib tursin
  useEffect(() => {
    const up: string[] = [];
    for (let p = pages.find((x) => x.id === current)?.parentId; p; p = pages.find((x) => x.id === p)?.parentId) up.push(p);
    if (up.length) expand(up, true);
  }, [current, pages.length]);

  const row = (p: Meta, group: string) => (
    <>
      <a {...link(`/p/${p.id}`)} aria-current={p.id === current ? "page" : undefined}>
        {p.id === current && <motion.span layoutId={`here-${group}`} className="drop" />}
        <Drop ink={p.ink} /><span className="name">{titleOf(p)}</span>
      </a>
    </>
  );
  const branch = (parentId: string | null) => (
    <ul>
      {pages.filter((p) => p.parentId === parentId).map((p) => {
        const kids = pages.some((c) => c.parentId === p.id), isOpen = expanded.has(p.id);
        return (
          <li key={p.id}>
            <div className="row">
              {kids ? <button className="icon small" aria-expanded={isOpen} aria-label={`${titleOf(p)}: ichki varaqlar`} onClick={() => expand([p.id], !isOpen)}><ChevronRight size={16} /></button> : <span className="small" />}
              {row(p, "tree")}
              <button className="icon small add" aria-label={`${titleOf(p)} ichida yangi varaq`} onClick={() => create(p.id)}><Plus size={16} /></button>
            </div>
            <AnimatePresence initial={false}>
              {kids && isOpen && <motion.div className="kids" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}>{branch(p.id)}</motion.div>}
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
  const favorites = pages.filter((p) => p.favorite);

  return (
    <aside className={open ? "side open" : "side"} data-glass>
      <p className="brand"><img src="/favicon.svg" alt="" width="24" height="24" /> Varaq</p>
      <button className="line" onClick={() => find({ kind: "search" })}><Search size={18} /> Qidirish <kbd>Ctrl K</kbd></button>
      <button className="line" onClick={() => create(null)}><Plus size={18} /> Yangi varaq</button>
      <nav aria-label="Varaqlar">
        {favorites.length > 0 && <><h2>Sevimlilar</h2><ul>{favorites.map((p) => <li key={p.id}><div className="row flat">{row(p, "fav")}</div></li>)}</ul></>}
        <h2>Varaqlar</h2>
        {branch(null)}
      </nav>
      <footer>
        <span className="name" title={me.email}>{me.name}</span>
        <button className="icon" aria-label="Savat" title="Savat" onClick={() => find({ kind: "trash" })}><Trash2 size={18} /></button>
        <button className="icon" aria-label={theme === "dark" ? "Yorug‘ rejim" : "Tungi rejim"} title={theme === "dark" ? "Yorug‘ rejim" : "Tungi rejim"} onClick={() => {
          const next = theme === "dark" ? "light" : "dark";
          document.documentElement.dataset.theme = next; localStorage.setItem("theme", next); setTheme(next);
        }}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
        <button className="icon" aria-label="Chiqish" title="Chiqish" onClick={signOut}><LogOut size={18} /></button>
      </footer>
    </aside>
  );
}
