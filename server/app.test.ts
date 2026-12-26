import assert from "node:assert/strict";
import { after, test } from "node:test";
import { buildApp, imageType, plainText } from "./app.ts";
import { connect } from "./db.ts";

// Faqat nomi _test bilan tugaydigan bazada ishlaydi, chunki uni tozalaydi
const url = process.env.TEST_DATABASE_URL ?? "";
assert.match(url, /_test$/, "TEST_DATABASE_URL kerak");
const origin = "https://t";
const ds = await connect(url);
await ds.query("TRUNCATE users CASCADE");
const app = await buildApp(ds, origin);
after(async () => { await app.close(); await ds.destroy(); });

function client() {
  let cookie = "";
  return async (method: string, path: string, payload?: object | Buffer, headers = {}) => {
    const r = await app.inject({ method: method as "GET", url: `/api${path}`, payload, headers: { origin, cookie, ...headers } });
    const c = r.cookies[0];
    if (c) cookie = `${c.name}=${c.value}`;
    return { code: r.statusCode, body: r.headers["content-type"]?.toString().includes("json") ? r.json() : r.rawPayload };
  };
}
const a = client(), b = client();
const make = async (parentId: string | null) => (await a("POST", "/pages", { parentId })).body.id as string;

test("hisob va kirish", async () => {
  assert.equal((await a("GET", "/me")).code, 401);
  assert.equal((await a("POST", "/register", { email: "A@x.uz", password: "qisqa", name: "A" })).code, 400);
  assert.equal((await a("POST", "/register", { email: "A@x.uz", password: "parol-1234", name: "A" })).code, 200);
  assert.equal((await b("POST", "/register", { email: "a@X.uz", password: "parol-1234", name: "B" })).code, 409);
  assert.equal((await b("POST", "/login", { email: "a@x.uz", password: "xato-parol" })).code, 401);
  assert.equal((await b("POST", "/register", { email: "b@x.uz", password: "parol-1234", name: "B" })).code, 200);
  assert.equal((await a("GET", "/me")).body.email, "a@x.uz");
  assert.equal((await a("POST", "/pages", { parentId: null }, { origin: "https://boshqa.wwwz.uz" })).code, 403);
});

test("begona sahifa ko‘rinmaydi va o‘zgarmaydi", async () => {
  const p = await make(null);
  for (const r of [b("GET", `/pages/${p}`), b("PATCH", `/pages/${p}`, { title: "x" }), b("POST", `/pages/${p}/trash`), b("DELETE", `/pages/${p}`), b("POST", "/pages", { parentId: p })])
    assert.equal((await r).code, 404);
});

test("versiya to‘qnashuvi matnni yo‘qotmaydi", async () => {
  const p = await make(null);
  const content = (t: string) => [{ type: "paragraph", content: [{ type: "text", text: t }] }];
  assert.equal((await a("PATCH", `/pages/${p}`, { content: content("birinchi 50%"), version: 1 })).body.version, 2);
  assert.equal((await a("PATCH", `/pages/${p}`, { content: content("eski"), version: 1 })).code, 409);
  assert.equal((await a("PATCH", `/pages/${p}`, { content: content("versiyasiz") })).code, 400);
  assert.equal((await a("GET", `/pages/${p}`)).body.content[0].content[0].text, "birinchi 50%");
  assert.equal((await a("GET", "/search?q=50%25")).body.length, 1);
  assert.equal((await a("GET", "/search?q=%25x")).body.length, 0);
  assert.equal((await b("GET", "/search?q=birinchi")).body.length, 0);
});

test("daraxt: sikl yo‘q, savat va tiklash", async () => {
  const root = await make(null), child = await make(root), leaf = await make(child);
  assert.equal((await a("PATCH", `/pages/${root}`, { parentId: leaf })).code, 400);
  assert.equal((await a("DELETE", `/pages/${root}`)).code, 400);
  await a("POST", `/pages/${root}/trash`);
  assert.equal((await a("POST", "/pages", { parentId: leaf })).code, 400);
  await a("POST", `/pages/${child}/restore`);
  const list = (await a("GET", "/pages")).body as { id: string; parentId: string | null; trashedAt: string | null }[];
  const get = (x: string) => list.find((p) => p.id === x)!;
  assert.ok(get(root).trashedAt);
  assert.equal(get(child).parentId, null);
  assert.equal(get(leaf).trashedAt, null);
  assert.equal((await a("DELETE", `/pages/${root}`)).code, 200);
  assert.equal((await a("GET", `/pages/${leaf}`)).code, 200);
});

test("ulashish yoqiladi, o‘chadi, savatda yopiladi", async () => {
  const p = await make(null);
  const { shareId } = (await a("PATCH", `/pages/${p}`, { shared: true })).body;
  const anon = client();
  assert.equal((await anon("GET", `/shared/${shareId}`)).code, 200);
  await a("PATCH", `/pages/${p}`, { shared: false });
  assert.equal((await anon("GET", `/shared/${shareId}`)).code, 404);
  const again = (await a("PATCH", `/pages/${p}`, { shared: true })).body.shareId;
  await a("POST", `/pages/${p}/trash`);
  assert.equal((await anon("GET", `/shared/${again}`)).code, 404);
});

test("faqat haqiqiy rasm yuklanadi", async () => {
  const type = { "content-type": "application/octet-stream" };
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const { body } = await a("POST", "/uploads", png, type);
  assert.deepEqual((await client()("GET", body.url.slice(4))).body, png);
  assert.equal((await a("POST", "/uploads", Buffer.from("<svg onload=alert(1)>"), type)).code, 415);
  assert.equal((await client()("POST", "/uploads", png, type)).code, 401);
  assert.equal(imageType(Buffer.from("")), null);
});

test("jadval va ichki bloklar matni", () => {
  assert.equal(plainText([{ content: { type: "tableContent", rows: [{ cells: [{ content: [{ text: "a" }] }, [{ text: "b" }]] }] }, children: [{ content: [{ type: "link", content: [{ text: "c" }] }] }] }]), "a b c");
});

test("chiqish sessiyani bekor qiladi", async () => {
  await b("POST", "/logout");
  assert.equal((await b("GET", "/me")).code, 401);
});
