import { buildApp } from "./app.ts";
import { connect } from "./db.ts";

const ds = await connect(process.env.DATABASE_URL!);
const app = await buildApp(ds, process.env.ORIGIN!);
await app.listen({ host: "0.0.0.0", port: 3000 });
for (const s of ["SIGTERM", "SIGINT"]) process.once(s, async () => { await app.close(); await ds.destroy(); process.exit(0); });
