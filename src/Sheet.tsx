import "@blocknote/mantine/style.css";
import type { PartialBlock } from "@blocknote/core";
import { uz } from "@blocknote/core/locales";
import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { Droplet, Ellipsis, FolderInput, Link2, Menu, Plus, Star, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ApiError, type FullPage, type Meta, notify, titleOf } from "./api";
import { link } from "./App";
import { INKS, setMarble } from "./marble";
import { createSaver, settled, type Status } from "./saver";
import { Drop } from "./Sidebar";

type Props = {
  meta: Meta; pages: Meta[]; change: (id: string, set: Partial<Meta>) => void; patch: (id: string, body: object) => Promise<unknown>;
  create: (parentId: string) => void; trash: (id: string) => void; move: () => void; restore: () => void; openMenu: () => void;
};
const STATUS: Record<Status, string> = { saved: "Saqlandi", saving: "Saqlanmoqda…", failed: "Saqlanmadi, qayta urinilmoqda", conflict: "Saqlanmadi" };

function useTheme() {
  const read = () => document.documentElement.dataset.theme as "light" | "dark";
  const [theme, set] = useState(read);
  useEffect(() => {
    const o = new MutationObserver(() => set(read()));
    o.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    return () => o.disconnect();
  }, []);
  return theme;
}

async function uploadFile(file: File) {
  try { return (await api<{ url: string }>("POST", "/uploads", file)).url; }
  catch (e) { notify((e as ApiError).status === 413 ? "Rasm 5 MB dan oshmasin (jami 100 MB)." : (e as Error).message); throw e; }
}

function Editor({ content, onChange }: { content: object[]; onChange?: (c: object[]) => void }) {
  const editor = useCreateBlockNote({
    initialContent: content.length ? (content as PartialBlock[]) : undefined, dictionary: uz, uploadFile,
  });
  const theme = useTheme();
  return <BlockNoteView editor={editor} theme={theme} editable={!!onChange} onChange={onChange && (() => onChange(editor.document))} />;
}

function Pop({ label, icon, children }: { label: string; icon: React.ReactNode; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current!.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current!.querySelector("button")!.focus(); } };
    addEventListener("pointerdown", away); addEventListener("keydown", esc);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="pop" ref={box}>
      <button className="icon" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>{icon}</button>
      <AnimatePresence>
        {open && <motion.div className="pane" initial={{ scale: 0.4, opacity: 0, borderRadius: 60 }} animate={{ scale: 1, opacity: 1, borderRadius: 22 }} exit={{ scale: 0.6, opacity: 0 }}>{children(() => setOpen(false))}</motion.div>}
      </AnimatePresence>
    </div>
  );
}

export function Sheet(props: Props) {
  const { meta, pages, change, patch, create, trash, move, restore, openMenu } = props;
  const [page, setPage] = useState<FullPage>();
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const [status, setStatus] = useState<Status>("saved");
  const saver = useRef<ReturnType<typeof createSaver>>(null);
  const title = useRef<HTMLTextAreaElement>(null);
  const trashed = !!meta.trashedAt;

  useEffect(() => {
    let gone = false;
    setPage(undefined); setError("");
    settled().then(() => api<FullPage>("GET", `/pages/${meta.id}`)).then((p) => {
      if (gone) return;
      saver.current = createSaver(p.id, p.version, (s) => { if (!gone) setStatus(s); });
      setStatus("saved"); setPage(p); change(p.id, { title: p.title });
    }).catch((e) => { if (!gone) setError(e.message); });
    return () => { gone = true; saver.current?.close(); saver.current = null; };
  }, [meta.id, round, change]);
  useEffect(() => { document.title = `${titleOf(meta)} · Varaq`; return () => { document.title = "Varaq"; }; }, [meta.title]);
  useEffect(() => { if (page && !page.title && !trashed) title.current?.focus(); }, [page]);
  useLayoutEffect(() => {
    const fit = () => { const t = title.current; if (t) { t.style.height = "0"; t.style.height = `${t.scrollHeight}px`; } };
    fit(); document.fonts.ready.then(fit);
    const o = new ResizeObserver(fit);
    if (title.current) o.observe(title.current);
    return () => o.disconnect();
  }, [meta.title, page]);

  const kids = pages.filter((p) => p.parentId === meta.id);
  const url = meta.shareId && `${location.origin}/s/${meta.shareId}`;

  return (
    <>
      <header className="bar">
        <button className="icon burger" aria-label="Menyu" onClick={openMenu}><Menu size={20} /></button>
        <span className={`status ${status}`} role="status">{trashed ? "Savatda" : STATUS[status]}</span>
        {!trashed && <>
          <button className="icon" aria-pressed={meta.favorite} aria-label="Sevimlilarga qo‘shish" title="Sevimli" onClick={() => patch(meta.id, { favorite: !meta.favorite })}><Star size={18} fill={meta.favorite ? "currentColor" : "none"} /></button>
          <Pop label="Bo‘yoq" icon={<Droplet size={18} />}>{() => (
            <div className="inks">{INKS.map((k, i) => (
              <button key={k.name} aria-pressed={meta.ink === i} onClick={() => patch(meta.id, { ink: i })}><Drop ink={i} />{k.name}</button>))}
            </div>)}
          </Pop>
          <Pop label="Ulashish" icon={<Link2 size={18} />}>{() => (
            <div className="share">
              <strong>{url ? "Havola ochiq" : "Faqat siz ko‘rasiz"}</strong>
              <p>{url ? "Havolani bilgan har kim shu varaqni o‘qiy oladi. Ichki varaqlar yopiq qoladi." : "Havola yarating, shunda uni bilganlar varaqni o‘qiy oladi, lekin o‘zgartira olmaydi."}</p>
              {url && <input readOnly value={url} aria-label="Ochiq havola" onFocus={(e) => e.target.select()} />}
              {url && <button className="primary" onClick={() => navigator.clipboard.writeText(url).then(() => notify("Havola nusxalandi."), () => notify("Nusxalab bo‘lmadi, havolani qo‘lda belgilang."))}>Nusxalash</button>}
              <button className={url ? "quiet danger" : "primary"} onClick={() => patch(meta.id, { shared: !url })}>{url ? "Havolani yopish" : "Havola yaratish"}</button>
            </div>)}
          </Pop>
          <Pop label="Boshqa amallar" icon={<Ellipsis size={18} />}>{(close) => (
            <div className="menu">
              <button onClick={() => { close(); create(meta.id); }}><Plus size={18} />Ichki varaq qo‘shish</button>
              <button onClick={() => { close(); move(); }}><FolderInput size={18} />Ko‘chirish</button>
              <button className="danger" onClick={() => { close(); trash(meta.id); }}><Trash2 size={18} />Savatga o‘tkazish</button>
            </div>)}
          </Pop>
        </>}
      </header>
      <motion.article className="sheet" initial={{ y: 70 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 130, damping: 20 }}>
        {trashed && <div className="notice" role="alert">Bu varaq savatda, uni o‘zgartirib bo‘lmaydi. <button className="quiet" onClick={restore}>Tiklash</button></div>}
        {status === "conflict" && (
          <div className="notice" role="alert">Bu varaq boshqa oynada o‘zgartirilgan. Qaysi matn qolsin?
            <button className="quiet" onClick={() => saver.current!.overwrite().catch((e) => notify(e.message))}>Shu oynadagi</button>
            <button className="quiet" onClick={() => { saver.current!.discard(); setRound(round + 1); }}>Boshqa oynadagi</button>
          </div>
        )}
        {error && <div className="notice" role="alert">{error} <button className="quiet" onClick={() => setRound(round + 1)}>Qayta urinish</button></div>}
        {page && <>
          <textarea ref={title} className="title" rows={1} maxLength={300} aria-label="Sarlavha" placeholder="Nomsiz varaq" value={meta.title} readOnly={trashed}
            onChange={(e) => { const t = e.target.value.replace(/\n/g, " "); change(meta.id, { title: t }); saver.current!.push({ title: t }); }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); document.querySelector<HTMLElement>(".sheet .bn-editor")?.focus(); } }} />
          {kids.length > 0 && <nav className="chips" aria-label="Ichki varaqlar">{kids.map((k) => <a key={k.id} {...link(`/p/${k.id}`)}><Drop ink={k.ink} />{titleOf(k)}</a>)}</nav>}
          <Editor key={`${round}-${trashed}`} content={page.content} onChange={trashed ? undefined : (content) => saver.current?.push({ content })} />
        </>}
      </motion.article>
    </>
  );
}

export function Shared({ id }: { id: string }) {
  const [page, setPage] = useState<Pick<FullPage, "id" | "title" | "ink" | "content">>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<FullPage>("GET", `/shared/${id}`).then((p) => { setPage(p); setMarble(p.id, p.ink); document.title = `${titleOf(p)} · Varaq`; }, (e) => { setMarble("varaq", 5); setError(e.message); });
  }, [id]);
  if (error) return <main className="center"><div className="slab" data-glass><h1>Varaq ochilmadi</h1><p>{error}</p><a className="primary" href="/">Bosh sahifa</a></div></main>;
  return (
    <main className="desk alone">
      <header className="bar"><a className="brand" href="/"><img src="/favicon.svg" alt="" width="22" height="22" /> Varaq</a></header>
      {page && <motion.article className="sheet" initial={{ y: 70 }} animate={{ y: 0 }}><h1 className="title">{titleOf(page)}</h1><Editor content={page.content} /></motion.article>}
    </main>
  );
}
