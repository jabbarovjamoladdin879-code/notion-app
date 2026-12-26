import { api, ApiError, notify } from "./api";

export type Status = "saved" | "saving" | "failed" | "conflict";
type Draft = { title?: string; content?: object[] };

const unsaved = new Set<() => void>();
let last: Promise<unknown> = Promise.resolve();
/** Sahifani qayta ochishdan oldin yuborilayotgan saqlash tugashini kutadi. */
export const settled = () => last;

/** Kutib turgan o‘zgarishlarni hoziroq yuboradi. */
export const saveAll = () => { for (const flush of unsaved) flush(); return last; };

addEventListener("beforeunload", (e) => { if (unsaved.size) { saveAll(); e.preventDefault(); } });
// Mobil brauzerlar beforeunload yubormaydi
addEventListener("visibilitychange", () => { if (document.hidden) saveAll(); });

export function createSaver(id: string, version: number, onStatus: (s: Status) => void) {
  let draft: Draft = {}, timer = 0, busy = false, open = true;

  async function run() {
    clearTimeout(timer);
    if (busy || !Object.keys(draft).length) return;
    const sending = draft;
    draft = {}; busy = true;
    onStatus("saving");
    try {
      const r = await api<{ version: number }>("PATCH", `/pages/${id}`, sending.content ? { ...sending, version } : sending);
      if (sending.content) version = r.version;
      busy = false;
      if (Object.keys(draft).length) return run();
      unsaved.delete(flush);
      onStatus("saved");
    } catch (e) {
      busy = false;
      draft = { ...sending, ...draft };
      const code = (e as ApiError).status;
      if (code === 409) {
        onStatus("conflict");
        if (!open) { unsaved.delete(flush); notify("Oxirgi o‘zgarishlar saqlanmadi: sahifa boshqa oynada tahrirlangan."); }
      } else if (code >= 400 && code < 500 && code !== 429) {
        onStatus("failed"); notify((e as Error).message);
      } else { onStatus("failed"); timer = window.setTimeout(flush, 4000); }
    }
  }
  const flush = () => (last = run());

  return {
    push(d: Draft) {
      draft = { ...draft, ...d };
      unsaved.add(flush);
      clearTimeout(timer);
      timer = window.setTimeout(flush, 600);
    },
    /** To‘qnashuvda foydalanuvchi o‘z matnini tanladi. */
    async overwrite() {
      version = (await api<{ version: number }>("GET", `/pages/${id}`)).version;
      await flush();
    },
    discard() { draft = {}; unsaved.delete(flush); },
    close() { open = false; flush(); },
  };
}
