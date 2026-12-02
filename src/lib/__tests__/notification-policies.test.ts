// Real RLS and trigger tests on disposable PostgreSQL; no production records.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const workspace = "10000000-0000-0000-0000-000000000001";
const foreign = "10000000-0000-0000-0000-000000000002";
const viewer = "20000000-0000-0000-0000-000000000001";
const editor = "20000000-0000-0000-0000-000000000002";
const admin = "20000000-0000-0000-0000-000000000003";
const suspended = "20000000-0000-0000-0000-000000000004";
let directory = "", port = "", started = false;

function pg(command: string, args: string[]) {
  return process.getuid?.() === 0
    ? execFileSync("setpriv", ["--reuid=1000", "--regid=1000", "--clear-groups", command, ...args], { encoding: "utf8", stdio: "pipe" })
    : execFileSync(command, args, { encoding: "utf8", stdio: "pipe" });
}
function sql(input: string) {
  return execFileSync("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-At"], {
    input, encoding: "utf8", stdio: "pipe",
    env: { ...process.env, PGHOST: directory, PGPORT: port, PGDATABASE: "postgres", PGUSER: "runner", PGPASSWORD: "", PGSSLMODE: "disable" },
  }).trim();
}
function asUser(user: string, query: string, role = "authenticated") {
  return sql(`BEGIN; SET LOCAL "request.jwt.claim.role"='${role}'; SET LOCAL "request.jwt.claim.sub"='${user}'; SET LOCAL ROLE ${role}; ${query}; ROLLBACK;`);
}
beforeAll(() => {
  directory = mkdtempSync(resolve(tmpdir(), "notification-policies-")); chmodSync(directory, 0o777);
  port = String(55000 + Math.floor(Math.random() * 5000));
  pg("initdb", ["-D", `${directory}/data`, "-U", "runner", "--auth=trust", "--no-locale"]);
  pg("pg_ctl", ["-D", `${directory}/data`, "-l", `${directory}/server.log`, "-o", `-k ${directory} -p ${port} -h ''`, "-w", "start"]); started = true;
  sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
    CREATE TABLE workspaces(id uuid PRIMARY KEY); INSERT INTO workspaces VALUES('${workspace}'),('${foreign}');
    CREATE TABLE posts(id uuid PRIMARY KEY);
    CREATE TABLE workspace_members(workspace_id uuid,user_id uuid,role text,status text);
    INSERT INTO workspace_members VALUES('${workspace}','${viewer}','viewer','active'),('${workspace}','${editor}','editor','active'),('${workspace}','${admin}','admin','active'),('${workspace}','${suspended}','admin','suspended');
    CREATE FUNCTION public.is_workspace_member(w uuid,u uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM workspace_members WHERE workspace_id=w AND user_id=u AND status='active') $$;
    CREATE TABLE post_comments(id uuid PRIMARY KEY);
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;`);
  sql(readFileSync(resolve("supabase/migrations/20260101000005_0005_create_notifications.sql"), "utf8"));
  sql(readFileSync(resolve("supabase/migrations/20260101000020_0020_protect_notification_read_state.sql"), "utf8"));
  sql(`INSERT INTO notifications(id,workspace_id,user_id,kind,title,body,actor_name)
    VALUES ${[viewer, editor, admin, suspended].map((user, index) => `('30000000-0000-0000-0000-00000000000${index + 1}','${workspace}','${user}','submission','Original','Body','Actor')`).join(",")},
    ('30000000-0000-0000-0000-000000000005','${foreign}','${viewer}','submission','Foreign','Body','Actor');`);
}, 30000);
afterAll(() => {
  if (started) pg("pg_ctl", ["-D", `${directory}/data`, "-m", "immediate", "-w", "stop"]);
  if (directory) rmSync(directory, { recursive: true, force: true });
});

describe("Notifications: only read state is writable by active recipients", () => {
  for (const [index, user] of [viewer, editor, admin].entries()) {
    const id = `30000000-0000-0000-0000-00000000000${index + 1}`;
    it(`allows own read and mark-read for ${user}, stamping the actual time`, () => {
      expect(asUser(user, "SELECT count(*) FROM notifications")).toContain("1");
      expect(asUser(user, `UPDATE notifications SET read_at='2000-01-01' WHERE id='${id}' RETURNING read_at=now(),title='Original',body='Body',actor_name='Actor'`)).toContain("t|t|t|t");
    });
    for (const [field, value] of Object.entries({
      id: "'40000000-0000-0000-0000-000000000001'", workspace_id: `'${foreign}'`, user_id: `'${suspended}'`,
      post_id: "'40000000-0000-0000-0000-000000000001'", kind: "'published'", title: "'Forged'", body: "'Forged'", actor_name: "'Forged'", created_at: "'2000-01-01'",
    })) {
      it(`blocks ${field} changes by ${user}`, () => expect(() => asUser(user, `UPDATE notifications SET ${field}=${value} WHERE id='${id}'`)).toThrow(/Somente o estado de leitura/));
    }
    it(`cannot change or read another recipient's notification as ${user}`, () => {
      expect(asUser(user, `WITH changed AS (UPDATE notifications SET read_at=now() WHERE user_id<>'${user}' RETURNING id) SELECT count(*) FROM changed`)).toContain("0");
    });
  }
  it("allows clearing the read state and no-op updates", () => {
    expect(asUser(viewer, `UPDATE notifications SET read_at=now() WHERE user_id='${viewer}'; UPDATE notifications SET read_at=NULL WHERE user_id='${viewer}' RETURNING read_at IS NULL; UPDATE notifications SET title=title WHERE user_id='${viewer}' RETURNING title`)).toContain("t");
  });
  for (const user of [suspended, ""]) {
    it(`denies reads and updates for suspended or absent identity ${user}`, () => {
      expect(asUser(user, "SELECT count(*) FROM notifications")).toContain("0");
      expect(asUser(user, "WITH changed AS (UPDATE notifications SET read_at=now() RETURNING id) SELECT count(*) FROM changed")).toContain("0");
    });
  }
  it("blocks own legacy foreign-workspace notification", () => {
    expect(asUser(viewer, `SELECT count(*) FROM notifications WHERE workspace_id='${foreign}'`)).toContain("0");
    expect(asUser(viewer, `WITH changed AS (UPDATE notifications SET read_at=now() WHERE workspace_id='${foreign}' RETURNING id) SELECT count(*) FROM changed`)).toContain("0");
  });
  it("does not grant administrators access to others' messages", () => expect(asUser(admin, `SELECT count(*) FROM notifications WHERE user_id='${viewer}'`)).toContain("0"));
  it("denies browser inserts and deletes", () => {
    expect(() => asUser(viewer, `INSERT INTO notifications(workspace_id,user_id,kind,title) VALUES('${workspace}','${viewer}','submission','Forged')`)).toThrow(/permission denied/);
    expect(() => asUser(admin, "DELETE FROM notifications")).toThrow(/permission denied/);
  });
  it("denies anonymous access", () => expect(() => asUser("", "SELECT * FROM notifications", "anon")).toThrow(/permission denied/));
  it("preserves verified service-role notification management", () => {
    expect(asUser("", "UPDATE notifications SET title='Server update' RETURNING title", "service_role")).toContain("Server update");
    expect(asUser("", `INSERT INTO notifications(workspace_id,user_id,kind,title) VALUES('${workspace}','${viewer}','published','Server created') RETURNING title`, "service_role")).toContain("Server created");
  });
  it("rejects missing identity even if a privileged connection bypasses RLS", () => expect(() => sql("BEGIN; UPDATE notifications SET read_at=now(); ROLLBACK;")).toThrow(/Você não pode alterar/));
});