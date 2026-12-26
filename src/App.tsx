import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api, type Me, type Meta, notify } from "./api";
import { Auth } from "./Auth";
import { Finder, type FinderMode } from "./Finder";
import { setMarble } from "./marble";
import { saveAll } from "./saver";
import { Sidebar } from "./Sidebar";

const loadSheet = () => import("./Sheet");
const Sheet = lazy(() => loadSheet().then((m) => ({ default: m.Sheet })));
const Shared = lazy(() => loadSheet().then((m) => ({ default: m.Shared })));

export function go(path: string, replace = false) {
  history[replace ? "replaceState" : "pushState"](null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}
/** Oddiy bosishni SPA o‘tishiga aylantiradi, Ctrl/o‘rta tugma brauzerda qoladi. */
export const link = (path: string) => ({
  href: path,
  onClick: (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); go(path);
  },
});

export function App() {
  const [path, setPath] = useState(location.pathname);
  const [toast, setToast] = useState("");
  useEffect(() => {
    const pop = () => setPath(location.pathname);
    let timer = 0;
    const show = (e: Event) => { setToast((e as CustomEvent).detail); clearTimeout(timer); timer = window.setTimeout(setToast, 5000, ""); };
    addEventListener("popstate", pop); addEventListener("notify", show);
    return () => { removeEventListener("popstate", pop); removeEventListener("notify", show); };
  }, []);
  const shared = path.match(/^\/s\/([\w-]+)$/)?.[1];
  return (
    <>
      {shared ? <Suspense><Shared id={shared} /></Suspense> : <Workspace path={path} />}
      <div className="toasts" role="status">
        <AnimatePresence>
          {toast && <motion.p key={toast} className="toast" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}>{toast}</motion.p>}
        </AnimatePresence>
      </div>
    </>
  );
}

function Workspace({ path }: { path: string }) {
  const [me, setMe] = useState<Me | null>();
  const [pages, setPages] = useState<Meta[]>();
  const [finder, setFinder] = useState<FinderMode | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [failed, setFailed] = useState(false);
  const id = path.match(/^\/p\/([\w-]+)$/)?.[1];

  const refresh = useCallback(async () => setPages(await api<Meta[]>("GET", "/pages")), []);
  useEffect(() => {
    api<Me>("GET", "/me").then(setMe, (e) => e.status === 401 ? setMe(null) : setFailed(true));
    const out = () => { setMe(null); setPages(undefined); };
    addEventListener("signed-out", out);
    return () => removeEventListener("signed-out", out);
  }, []);
  useEffect(() => { loadSheet(); if (me) refresh().catch(() => setFailed(true)); }, [me, refresh]);
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyK" && me) { e.preventDefault(); setFinder({ kind: "search" }); }
      if (e.key === "Escape") setDrawer(false);
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [me]);

  const live = pages?.filter((p) => !p.trashedAt);
  const page = pages?.find((p) => p.id === id);
  useEffect(() => { if (page) setMarble(page.id, page.ink); else if (me) setMarble("varaq", 0); }, [page?.id, page?.ink, me]);
  useEffect(() => {
    if (id || !live?.length) return;
    go(`/p/${live.reduce((a, b) => (a.updatedAt > b.updatedAt ? a : b)).id}`, true);
  }, [id, pages]);

  const change = useCallback((pageId: string, set: Partial<Meta>) =>
    setPages((all) => all?.map((p) => (p.id === pageId ? { ...p, ...set } : p))), []);

  if (failed) return <main className="center"><div className="slab" data-glass><h1>Aloqa uzildi</h1><p>Serverga ulanib bo‘lmadi.</p><button className="primary" onClick={() => location.reload()}>Qayta urinish</button></div></main>;
  if (me === null) return <Auth onDone={setMe} />;
  if (!me || !pages || !live) return null;

  const guard = (run: () => Promise<unknown>) => run().catch((e: Error) => notify(e.message));
  const create = (parentId: string | null) => guard(async () => {
    const made = await api<Meta>("POST", "/pages", { parentId, ink: pages.find((p) => p.id === parentId)?.ink ?? pages.length % 6 });
    setPages((all) => [...all!, made]);
    go(`/p/${made.id}`);
  });
  const patch = (pageId: string, body: object) => guard(async () => {
    const { shareId } = await api<{ shareId: string | null }>("PATCH", `/pages/${pageId}`, body);
    const { shared: _, ...set } = body as { shared?: boolean };
    change(pageId, { ...set, shareId });
  });
  const trash = (pageId: string) => guard(async () => {
    await api("POST", `/pages/${pageId}/trash`);
    await refresh(); go("/");
    notify("Savatga o‘tkazildi. U yerdan tiklash mumkin.");
  });

  return (
    <div className="app">
      <Sidebar me={me} pages={live} current={id} open={drawer} create={create} find={setFinder}
        signOut={() => guard(async () => { await saveAll(); await api("POST", "/logout"); go("/"); setPages(undefined); setMe(null); })} />
      {drawer && <button className="scrim" aria-label="Menyuni yopish" onClick={() => setDrawer(false)} />}
      <main className="desk">
        {page ? (
          <Suspense>
            <Sheet key={page.id} meta={page} pages={live} change={change} patch={patch} create={create} trash={trash}
              move={() => setFinder({ kind: "move", page })} openMenu={() => setDrawer(true)}
              restore={() => guard(async () => { await api("POST", `/pages/${page.id}/restore`); await refresh(); })} />
          </Suspense>
        ) : (
          <div className="center">
            <div className="slab" data-glass>
              <h1>{id ? "Sahifa topilmadi" : `Salom, ${me.name}`}</h1>
              <p>{id ? "U o‘chirilgan yoki boshqa hisobga tegishli." : "Bu yerda hali hech narsa yo‘q. Birinchi varaqni oching va yozishni boshlang."}</p>
              {id ? <a className="primary" {...link("/")}>Varaqlarimga qaytish</a>
                : <button className="primary" onClick={() => create(null)}>Birinchi varaqni ochish</button>}
              {!id && pages.length > 0 && <button className="quiet" onClick={() => setFinder({ kind: "trash" })}>Savatni ko‘rish</button>}
            </div>
          </div>
        )}
      </main>
      {finder && <Finder mode={finder} pages={pages} close={() => setFinder(null)} patch={patch} refresh={refresh} />}
    </div>
  );
}
