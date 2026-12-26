import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import compress from "@fastify/compress";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import serveStatic from "@fastify/static";
import Fastify, { type FastifyRequest } from "fastify";
import { type DataSource, ILike, IsNull, LessThan, MoreThan, Not } from "typeorm";
import { type Page, Pages, Sessions, Uploads, Users } from "./db.ts";

const COOKIE = "__Host-varaq";
const DAY = 86_400_000;
const UPLOAD_QUOTA = 100 * 1024 * 1024;
const kdf = promisify(scrypt) as (p: string, salt: Buffer, len: number) => Promise<Buffer>;

async function hashPassword(p: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await kdf(p, salt, 64)).toString("hex")}`;
}
async function checkPassword(p: string, stored: string) {
  const [salt, hash] = stored.split(":").map((s) => Buffer.from(s, "hex"));
  return timingSafeEqual(await kdf(p, salt, 64), hash);
}
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Blok daraxtidagi barcha matn (qidiruv uchun). */
export function plainText(node: unknown): string {
  if (Array.isArray(node)) return node.map(plainText).filter(Boolean).join(" ");
  if (!node || typeof node !== "object") return "";
  const o = node as Record<string, unknown>;
  if (typeof o.text === "string") return o.text;
  return [o.content, o.children, o.rows, o.cells].map(plainText).filter(Boolean).join(" ");
}

/** Rasm turini mijoz sarlavhasidan emas, baytlaridan aniqlaydi. */
export function imageType(b: Buffer) {
  const hex = b.toString("hex", 0, 4);
  if (hex === "89504e47") return "image/png";
  if (hex.startsWith("ffd8ff")) return "image/jpeg";
  if (hex === "47494638") return "image/gif";
  if (hex === "52494646" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

const fail = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });
const id = { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } };
const body = (properties: object, required: string[] = []) => ({
  type: "object", additionalProperties: false, minProperties: 1, properties, required,
});
const credentials = {
  email: { type: "string", format: "email", maxLength: 200 },
  password: { type: "string", minLength: 8, maxLength: 200 },
};
const LIST = { id: true, parentId: true, title: true, ink: true, favorite: true, shareId: true, trashedAt: true, updatedAt: true } as const;

export async function buildApp(ds: DataSource, origin: string, logger = false) {
  // trustProxy: port faqat 127.0.0.1 da, X-Forwarded-For ni nginx o‘zi yozadi
  const app = Fastify({ trustProxy: true, logger, bodyLimit: 2 * 1024 * 1024 });
  const users = ds.getRepository(Users), sessions = ds.getRepository(Sessions);
  const pages = ds.getRepository(Pages), uploads = ds.getRepository(Uploads);

  await app.register(cookie);
  await app.register(compress);
  await app.register(rateLimit, { max: 600, timeWindow: "1 minute" });

  app.setErrorHandler((e: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    const code = e.statusCode ?? 500;
    if (code >= 500) { console.error(req.method, req.url, e); return reply.code(500).send({ message: "Serverda xatolik. Birozdan keyin qayta urinib ko‘ring." }); }
    const message = e.validation ? "Ma'lumot noto‘g'ri to‘ldirilgan."
      : code === 429 ? "Juda ko‘p urinish. Bir daqiqadan keyin qayta urining."
      : code === 413 ? "Hajmi juda katta." : e.message;
    return reply.code(code).send({ message });
  });

  app.addHook("onRequest", async (req, reply) => {
    reply.headers({
      "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' https:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    // Boshqa *.wwwz.uz saytlar "same-site" hisoblanadi, SameSite yetmaydi
    if (!["GET", "HEAD"].includes(req.method) && req.headers.origin !== origin) throw fail(403, "Ruxsat berilmagan manba.");
  });

  async function auth(req: FastifyRequest) {
    const token = req.cookies[COOKIE];
    const s = token && (await sessions.findOneBy({ token: sha(token), expiresAt: MoreThan(new Date()) }));
    if (!s) throw fail(401, "Avval kiring.");
    return s.userId;
  }
  async function own(userId: string, pageId: string) {
    const p = await pages.findOneBy({ id: pageId, userId });
    if (!p) throw fail(404, "Sahifa topilmadi.");
    return p;
  }
  /** Sahifa va uning barcha avlodlari. UNION takrorlanishni to‘xtatadi. */
  const subtree = async (root: string): Promise<string[]> =>
    (await ds.query(
      `WITH RECURSIVE t AS (SELECT id FROM pages WHERE id = $1 UNION SELECT p.id FROM pages p JOIN t ON p."parentId" = t.id) SELECT id FROM t`,
      [root],
    )).map((r: { id: string }) => r.id);

  const cookieOptions = { path: "/", httpOnly: true, secure: true, sameSite: "lax" } as const;
  async function startSession(userId: string) {
    const token = randomBytes(32).toString("hex");
    await sessions.delete({ expiresAt: LessThan(new Date()) });
    await sessions.insert({ token: sha(token), userId, expiresAt: new Date(Date.now() + 30 * DAY) });
    return token;
  }

  // ---- Hisob
  const strict = { rateLimit: { max: 10, timeWindow: "1 minute" } };

  app.post<{ Body: { email: string; password: string; name: string } }>("/api/register", {
    config: strict,
    schema: { body: body({ ...credentials, name: { type: "string", minLength: 1, maxLength: 80, pattern: "\\S" } }, ["email", "password", "name"]) },
  }, async (req, reply) => {
    const email = req.body.email.toLowerCase();
    const password = await hashPassword(req.body.password);
    const made = await users.createQueryBuilder().insert()
      .values({ email, name: req.body.name.trim(), password }).orIgnore().returning(["id"]).execute();
    const userId = made.raw[0]?.id;
    if (!userId) throw fail(409, "Bu email bilan hisob bor. Kirishni tanlang.");
    reply.setCookie(COOKIE, await startSession(userId), { ...cookieOptions, maxAge: 30 * 86400 });
    return { email, name: req.body.name.trim() };
  });

  const dummy = await hashPassword(randomUUID());
  app.post<{ Body: { email: string; password: string } }>("/api/login", {
    config: strict, schema: { body: body(credentials, ["email", "password"]) },
  }, async (req, reply) => {
    const u = await users.findOneBy({ email: req.body.email.toLowerCase() });
    const ok = await checkPassword(req.body.password, u?.password ?? dummy);
    if (!u || !ok) throw fail(401, "Email yoki parol noto‘g'ri.");
    reply.setCookie(COOKIE, await startSession(u.id), { ...cookieOptions, maxAge: 30 * 86400 });
    return { email: u.email, name: u.name };
  });

  app.post("/api/logout", async (req, reply) => {
    const token = req.cookies[COOKIE];
    if (token) await sessions.delete({ token: sha(token) });
    reply.clearCookie(COOKIE, cookieOptions);
    return { ok: true };
  });

  app.get("/api/me", async (req) => {
    const u = await users.findOneByOrFail({ id: await auth(req) });
    return { email: u.email, name: u.name };
  });

  // ---- Sahifalar
  app.get("/api/pages", async (req) =>
    pages.find({ select: LIST, where: { userId: await auth(req) }, order: { createdAt: "ASC" } }));

  app.get<{ Querystring: { q: string } }>("/api/search", {
    schema: { querystring: { type: "object", required: ["q"], properties: { q: { type: "string", minLength: 1, maxLength: 100 } } } },
  }, async (req) => {
    const userId = await auth(req);
    const like = ILike(`%${req.query.q.replace(/[\\%_]/g, "\\$&")}%`);
    // shortcut: ketma-ket ILIKE, bitta foydalanuvchida minglab sahifa bo‘lsa pg_trgm indeks qo‘shish kerak
    const found = await pages.find({
      select: { id: true, title: true, text: true, ink: true },
      where: [{ userId, trashedAt: IsNull(), title: like }, { userId, trashedAt: IsNull(), text: like }],
      order: { updatedAt: "DESC" }, take: 20,
    });
    return found.map(({ text, ...p }) => {
      const at = Math.max(0, text.toLowerCase().indexOf(req.query.q.toLowerCase()) - 30);
      return { ...p, snippet: text.slice(at, at + 110) };
    });
  });

  app.get<{ Params: { id: string } }>("/api/pages/:id", { schema: { params: id } }, async (req) => {
    const { text: _, userId: __, ...page } = await own(await auth(req), req.params.id);
    return page;
  });

  async function checkParent(userId: string, parentId: string | null | undefined) {
    if (parentId && (await own(userId, parentId)).trashedAt) throw fail(400, "Savatdagi sahifa ichiga qo‘yib bo‘lmaydi.");
  }
  const parentId = { type: ["string", "null"], format: "uuid" };
  const ink = { type: "integer", minimum: 0, maximum: 5 };

  app.post<{ Body: { parentId: string | null; ink?: number } }>("/api/pages", {
    schema: { body: body({ parentId, ink }, ["parentId"]) },
  }, async (req) => {
    const userId = await auth(req);
    await checkParent(userId, req.body.parentId);
    const { identifiers } = await pages.insert({ userId, ...req.body });
    return pages.findOne({ select: LIST, where: { id: identifiers[0].id } });
  });

  type Patch = Partial<Pick<Page, "title" | "ink" | "favorite" | "parentId">> & { content?: unknown[]; version?: number; shared?: boolean };
  app.patch<{ Params: { id: string }; Body: Patch }>("/api/pages/:id", {
    schema: {
      params: id,
      body: {
        ...body({
          title: { type: "string", maxLength: 300 }, ink, favorite: { type: "boolean" }, parentId, shared: { type: "boolean" },
          content: { type: "array", items: { type: "object" } }, version: { type: "integer" },
        }),
        dependencies: { content: ["version"] },
      },
    },
  }, async (req) => {
    const userId = await auth(req);
    const page = await own(userId, req.params.id);
    const { content, version, shared, ...rest } = req.body;
    if (rest.parentId) {
      await checkParent(userId, rest.parentId);
      if ((await subtree(page.id)).includes(rest.parentId)) throw fail(400, "Sahifani o‘zining ichiga ko‘chirib bo‘lmaydi.");
    }
    const set: Record<string, unknown> = { ...rest };
    if (shared !== undefined) set.shareId = shared ? (page.shareId ?? randomUUID()) : null;
    if (content || rest.title !== undefined) set.updatedAt = new Date();
    if (content) Object.assign(set, {
      // Postgres jsonb/text NUL belgisini qabul qilmaydi
      content: JSON.parse(JSON.stringify(content).replaceAll("\\u0000", "")),
      text: plainText(content).replaceAll("\0", ""), version: version! + 1,
    });
    if (typeof set.title === "string") set.title = set.title.replaceAll("\0", "");
    // Boshqa oynadagi yangi matnni ustidan yozib yubormaslik uchun versiya shart
    const done = await pages.update({ id: page.id, ...(content && { version }) }, set);
    if (!done.affected) throw fail(409, "Sahifa boshqa oynada o‘zgartirilgan.");
    return { version: content ? version! + 1 : page.version, shareId: "shareId" in set ? set.shareId : page.shareId };
  });

  app.post<{ Params: { id: string } }>("/api/pages/:id/trash", { schema: { params: id } }, async (req) => {
    const page = await own(await auth(req), req.params.id);
    await ds.query(`UPDATE pages SET "trashedAt" = now(), "shareId" = NULL WHERE id = ANY($1) AND "trashedAt" IS NULL`, [await subtree(page.id)]);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/api/pages/:id/restore", { schema: { params: id } }, async (req) => {
    const userId = await auth(req);
    const page = await own(userId, req.params.id);
    await ds.transaction(async (tx) => {
      await tx.query(`UPDATE pages SET "trashedAt" = NULL WHERE id = ANY($1)`, [await subtree(page.id)]);
      // Otasi hali savatda bo‘lsa sahifa yuqori darajaga chiqadi
      if (page.parentId && (await tx.existsBy(Pages, { id: page.parentId, trashedAt: Not(IsNull()) })))
        await tx.update(Pages, { id: page.id }, { parentId: null });
    });
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/api/pages/:id", { schema: { params: id } }, async (req) => {
    const page = await own(await auth(req), req.params.id);
    if (!page.trashedAt) throw fail(400, "Avval savatga o‘tkazing.");
    await pages.delete({ id: page.id });
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>("/api/shared/:id", { schema: { params: id } }, async (req) => {
    const p = await pages.findOne({ select: { id: true, title: true, ink: true, content: true }, where: { shareId: req.params.id, trashedAt: IsNull() } });
    if (!p) throw fail(404, "Bu havola yopilgan yoki mavjud emas.");
    return p;
  });

  // ---- Rasmlar
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: 5 * 1024 * 1024 }, (_req, b, done) => done(null, b));
  app.post("/api/uploads", { bodyLimit: 5 * 1024 * 1024, config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req) => {
    const userId = await auth(req);
    const data = req.body as Buffer;
    const mime = Buffer.isBuffer(data) ? imageType(data) : null;
    if (!mime) throw fail(415, "Faqat PNG, JPG, GIF yoki WebP rasm yuklanadi.");
    if (((await uploads.sum("size", { userId })) ?? 0) + data.length > UPLOAD_QUOTA) throw fail(413, "Rasmlar uchun 100 MB joy tugadi.");
    const { identifiers } = await uploads.insert({ userId, mime, size: data.length, data });
    return { url: `/api/uploads/${identifiers[0].id}` };
  });
  // Ochiq: manzil taxmin qilib bo‘lmaydigan UUID, ulashilgan sahifalarda ham ko‘rinishi kerak
  app.get<{ Params: { id: string } }>("/api/uploads/:id", { schema: { params: id } }, async (req, reply) => {
    const f = await uploads.findOne({ select: { mime: true, data: true }, where: { id: req.params.id } });
    if (!f) throw fail(404, "Rasm topilmadi.");
    return reply.type(f.mime).header("cache-control", "public, max-age=31536000, immutable").send(f.data);
  });

  // ---- Frontend
  const dist = resolve(import.meta.dirname, "../dist");
  if (existsSync(dist)) await app.register(serveStatic, {
    root: dist, cacheControl: false,
    setHeaders: (res, path) => { res.header("cache-control", path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache"); },
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.method !== "GET" || /^\/(api|assets)\//.test(req.url) || !existsSync(dist)) return reply.code(404).send({ message: "Topilmadi." });
    if (req.url !== "/") reply.header("x-robots-tag", "noindex");
    return reply.sendFile("index.html");
  });
  return app;
}
