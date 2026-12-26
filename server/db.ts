import { DataSource, EntitySchema, type MigrationInterface, type QueryRunner } from "typeorm";

export type User = { id: string; email: string; name: string; password: string; createdAt: Date };
export type Session = { token: string; userId: string; expiresAt: Date };
export type Page = {
  id: string; userId: string; parentId: string | null; title: string; ink: number; favorite: boolean;
  content: unknown[]; text: string; version: number; shareId: string | null; trashedAt: Date | null;
  createdAt: Date; updatedAt: Date;
};
export type Upload = { id: string; userId: string; mime: string; size: number; data: Buffer };

const now = () => "now()";
const owner = { type: "uuid", foreignKey: { target: "user", onDelete: "CASCADE" } } as const;

export const Users = new EntitySchema<User>({
  name: "user", tableName: "users",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    email: { type: "text", unique: true },
    name: { type: "text" },
    password: { type: "text" },
    createdAt: { type: "timestamptz", default: now },
  },
});
export const Sessions = new EntitySchema<Session>({
  name: "session", tableName: "sessions",
  columns: {
    token: { type: "text", primary: true },
    userId: owner,
    expiresAt: { type: "timestamptz" },
  },
});
export const Pages = new EntitySchema<Page>({
  name: "page", tableName: "pages",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    userId: owner,
    parentId: { type: "uuid", nullable: true, foreignKey: { target: "page", onDelete: "CASCADE" } },
    title: { type: "text", default: "" },
    ink: { type: "smallint", default: 0 },
    favorite: { type: "boolean", default: false },
    content: { type: "jsonb", default: [] },
    text: { type: "text", default: "" },
    version: { type: "int", default: 1 },
    shareId: { type: "uuid", nullable: true, unique: true },
    trashedAt: { type: "timestamptz", nullable: true },
    createdAt: { type: "timestamptz", default: now },
    updatedAt: { type: "timestamptz", default: now },
  },
});
export const Uploads = new EntitySchema<Upload>({
  name: "upload", tableName: "uploads",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    userId: owner,
    mime: { type: "text" },
    size: { type: "int" },
    data: { type: "bytea", select: false },
  },
});

class Init1798272000000 implements MigrationInterface {
  name = "Init1798272000000";
  async up(q: QueryRunner) {
    await q.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, name text NOT NULL,
        password text NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now());
      CREATE TABLE sessions (
        token text PRIMARY KEY, "userId" uuid NOT NULL REFERENCES users ON DELETE CASCADE, "expiresAt" timestamptz NOT NULL);
      CREATE TABLE pages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "userId" uuid NOT NULL REFERENCES users ON DELETE CASCADE,
        "parentId" uuid REFERENCES pages ON DELETE CASCADE, title text NOT NULL DEFAULT '', ink smallint NOT NULL DEFAULT 0,
        favorite boolean NOT NULL DEFAULT false, content jsonb NOT NULL DEFAULT '[]', text text NOT NULL DEFAULT '',
        version int NOT NULL DEFAULT 1, "shareId" uuid UNIQUE, "trashedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now());
      CREATE INDEX pages_user ON pages ("userId", "createdAt");
      CREATE INDEX pages_parent ON pages ("parentId");
      CREATE TABLE uploads (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "userId" uuid NOT NULL REFERENCES users ON DELETE CASCADE,
        mime text NOT NULL, size int NOT NULL, data bytea NOT NULL);
      CREATE INDEX uploads_user ON uploads ("userId");`);
  }
  async down(q: QueryRunner) {
    await q.query("DROP TABLE uploads, pages, sessions, users");
  }
}

export const connect = (url: string) =>
  new DataSource({
    type: "postgres", url, entities: [Users, Sessions, Pages, Uploads],
    migrations: [Init1798272000000], migrationsRun: true, poolSize: 10,
  }).initialize();
