export type Meta = {
  id: string; parentId: string | null; title: string; ink: number; favorite: boolean;
  shareId: string | null; trashedAt: string | null; updatedAt: string;
};
export type FullPage = Meta & { content: object[]; version: number };
export type Me = { email: string; name: string };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T = { ok: true }>(method: string, path: string, body?: object): Promise<T> {
  const raw = body instanceof Blob;
  const payload = body && (raw ? body : JSON.stringify(body));
  const r = await fetch(`/api${path}`, {
    // Sahifa yopilsa ham so‘rov yetib boradi. shortcut: brauzer 64 KB gacha ruxsat beradi, kattaroq varaqda ogohlantirish chiqadi
    method, keepalive: typeof payload === "string" && payload.length < 20_000,
    headers: body && { "content-type": raw ? "application/octet-stream" : "application/json" },
    body: payload,
  }).catch(() => { throw new ApiError(0, "Internet aloqasi yo‘q."); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && path !== "/me" && path !== "/login") dispatchEvent(new Event("signed-out"));
    throw new ApiError(r.status, data.message ?? "Server javob bermayapti.");
  }
  return data;
}

export const notify = (message: string) => dispatchEvent(new CustomEvent("notify", { detail: message }));
export const titleOf = (p: { title: string }) => p.title || "Nomsiz varaq";
