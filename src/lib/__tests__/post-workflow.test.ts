// Runs the real migration against a disposable PostgreSQL cluster, never the app database.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const workspace = "10000000-0000-0000-0000-000000000001";
const otherWorkspace = "10000000-0000-0000-0000-000000000002";
const viewer = "20000000-0000-0000-0000-000000000001";
const admin = "20000000-0000-0000-0000-000000000002";
const editor = "20000000-0000-0000-0000-000000000003";
const account = "30000000-0000-0000-0000-000000000001";
const otherAccount = "30000000-0000-0000-0000-000000000002";
let directory = "";
let started = false;
let port = "";

function pg(command: string, args: string[]) {
  return process.getuid?.() === 0
    ? execFileSync("setpriv", ["--reuid=1000", "--regid=1000", "--clear-groups", command, ...args], { encoding: "utf8", stdio: "pipe" })
    : execFileSync(command, args, { encoding: "utf8", stdio: "pipe" });
}
function sql(query: string) {
  return execFileSync("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-At"], {
    input: query, encoding: "utf8", stdio: "pipe",
    env: { ...process.env, PGHOST: directory, PGPORT: port, PGDATABASE: "postgres", PGUSER: "test_runner", PGPASSWORD: "", PGSSLMODE: "disable" },
  }).trim();
}
function asUser(user: string, query: string, role = "authenticated") {
  return sql(`BEGIN; SET LOCAL "request.jwt.claim.sub" = '${user}'; SET LOCAL "request.jwt.claim.role" = '${role}'; ${query}; ROLLBACK;`);
}
const insert = (fields = "", values = "") =>
  `INSERT INTO posts (workspace_id, user_id${fields}) VALUES ('${workspace}', '${viewer}'${values})`;
const draft = insert();

beforeAll(() => {
  directory = mkdtempSync(resolve(tmpdir(), "post-workflow-test-"));
  chmodSync(directory, 0o777);
  port = String(55000 + Math.floor(Math.random() * 5000));
  pg("initdb", ["-D", `${directory}/data`, "-U", "test_runner", "--auth=trust", "--no-locale"]);
  pg("pg_ctl", ["-D", `${directory}/data`, "-l", `${directory}/server.log`, "-o", `-k ${directory} -p ${port} -h ''`, "-w", "start"]);
  started = true;
  sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;
    CREATE TABLE workspace_members (workspace_id uuid, user_id uuid, role text, status text DEFAULT 'active');
    INSERT INTO workspace_members VALUES ('${workspace}', '${viewer}', 'viewer'), ('${workspace}', '${admin}', 'admin'), ('${workspace}', '${editor}', 'editor');
    CREATE FUNCTION public.has_workspace_role(w uuid, u uuid, r text) RETURNS boolean LANGUAGE sql AS $$
      SELECT EXISTS (SELECT 1 FROM workspace_members WHERE workspace_id=w AND user_id=u AND role=r AND status='active') $$;
    CREATE FUNCTION public.is_workspace_member(w uuid, u uuid) RETURNS boolean LANGUAGE sql AS $$
      SELECT EXISTS (SELECT 1 FROM workspace_members WHERE workspace_id=w AND user_id=u AND status='active') $$;
    CREATE TABLE instagram_accounts (id uuid PRIMARY KEY, workspace_id uuid);
    INSERT INTO instagram_accounts VALUES ('${account}','${workspace}'), ('${otherAccount}','${otherWorkspace}');
    CREATE TABLE posts (workspace_id uuid, user_id uuid, instagram_account_id uuid, caption text DEFAULT '', status text DEFAULT 'draft', approval_status text DEFAULT 'not_required',
      published_at timestamptz, instagram_media_id text, facebook_post_id text, error_message text, facebook_error text,
      approval_reviewed_by uuid, approval_reviewed_at timestamptz, approval_requested_at timestamptz);
    CREATE FUNCTION enforce_post_approval() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.status IN ('scheduled','processing') AND NEW.approval_status IN ('pending','changes_requested') THEN
        RAISE EXCEPTION 'Esta publicação precisa ser aprovada por um revisor antes de ser agendada.';
      END IF; RETURN NEW; END $$;
    CREATE TRIGGER posts_enforce_approval BEFORE INSERT OR UPDATE ON posts FOR EACH ROW EXECUTE FUNCTION enforce_post_approval();
    GRANT USAGE ON SCHEMA public, auth TO authenticated;
    GRANT SELECT, INSERT, UPDATE ON posts TO authenticated;
    GRANT SELECT ON workspace_members TO authenticated;
    ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "posts read" ON posts FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id,auth.uid()));
    CREATE POLICY "posts insert" ON posts FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id,auth.uid()) AND user_id=auth.uid());
    CREATE POLICY "posts update" ON posts FOR UPDATE TO authenticated USING (public.is_workspace_member(workspace_id,auth.uid()));`);
  sql(readFileSync(resolve("supabase/migrations/20260101000016_0016_protect_post_approval_and_publication_results.sql"), "utf8"));
  sql(readFileSync(resolve("supabase/migrations/20260101000017_0017_protect_post_tenancy_and_account_links.sql"), "utf8"));
}, 30000);
afterAll(() => {
  if (started) pg("pg_ctl", ["-D", `${directory}/data`, "-m", "immediate", "-w", "stop"]);
  if (directory) rmSync(directory, { recursive: true, force: true });
});

describe("Post workflow database protection", () => {
  for (const user of [viewer, admin, editor]) {
    for (const [field, value] of [["workspace_id", otherWorkspace], ["user_id", admin]]) {
      it(`blocks ${field} reassignment by ${user}`, () => {
        expect(() => asUser(user, `${draft}; UPDATE posts SET ${field}='${value}'`)).toThrow(/organização e o autor/);
      });
    }
    it(`allows same-organization account creation and replacement for ${user}`, () => {
      expect(asUser(user, `${insert(",instagram_account_id", `,'${account}'`)} RETURNING instagram_account_id`)).toContain(account);
      expect(asUser(user, `${draft}; UPDATE posts SET instagram_account_id='${account}' RETURNING instagram_account_id`)).toContain(account);
    });
    it(`blocks cross-organization account insertion and replacement for ${user}`, () => {
      expect(() => asUser(user, insert(",instagram_account_id", `,'${otherAccount}'`))).toThrow(/mesma organização/);
      expect(() => asUser(user, `${draft}; UPDATE posts SET instagram_account_id='${otherAccount}'`)).toThrow(/mesma organização/);
    });
  }
  it("enforces tenancy even for the privileged publisher", () => {
    expect(() => asUser("", `${draft}; UPDATE posts SET workspace_id='${otherWorkspace}'`, "service_role")).toThrow(/organização e o autor/);
    expect(() => asUser("", `${draft}; UPDATE posts SET user_id='${admin}'`, "service_role")).toThrow(/organização e o autor/);
    expect(() => asUser("", insert(",instagram_account_id", `,'${otherAccount}'`), "service_role")).toThrow(/mesma organização/);
  });
  it("rejects a nonexistent account", () => {
    expect(() => asUser(admin, insert(",instagram_account_id", ",'30000000-0000-0000-0000-000000000099'"))).toThrow(/mesma organização/);
  });
  it("permits removing an account link without changing ownership", () => {
    expect(asUser(admin, `${insert(",instagram_account_id", `,'${account}'`)}; UPDATE posts SET instagram_account_id=NULL RETURNING instagram_account_id IS NULL`)).toContain("t");
  });
  it("enforces the update WITH CHECK on the resulting workspace", () => {
    expect(() => sql(`BEGIN; ALTER TABLE posts DISABLE TRIGGER posts_01_protect_tenancy;
      SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.role"='authenticated'; SET LOCAL "request.jwt.claim.sub"='${viewer}';
      ${draft}; UPDATE posts SET workspace_id='${otherWorkspace}'; ROLLBACK;`)).toThrow(/row-level security/);
  });
  it("allows authenticated draft, review submission and scheduling through RLS", () => {
    expect(asUser(viewer, `SET LOCAL ROLE authenticated; ${draft}; UPDATE posts SET instagram_account_id='${account}',status='scheduled' RETURNING status`)).toContain("scheduled");
    expect(asUser(viewer, `SET LOCAL ROLE authenticated; ${draft}; UPDATE posts SET approval_status='pending' RETURNING approval_status`)).toContain("pending");
  });
  for (const user of [viewer, admin, editor]) {
    it(`keeps draft creation and default not_required for ${user}`, () => {
      expect(asUser(user, `${draft} RETURNING status || '/' || approval_status`)).toContain("draft/not_required");
    });
    it(`keeps scheduling and submission for ${user}`, () => {
      expect(asUser(user, `${insert(",status", ",'scheduled'")} RETURNING status`)).toContain("scheduled");
      expect(asUser(user, `${insert(",approval_status", ",'pending'")} RETURNING approval_requested_at IS NOT NULL`)).toContain("t");
    });
    for (const status of ["processing", "published", "failed"]) {
      it(`blocks ${status} insert/update from ${user}`, () => {
        expect(() => asUser(user, insert(",status", `,'${status}'`))).toThrow();
        expect(() => asUser(user, `${draft}; UPDATE posts SET status='${status}'`)).toThrow();
      });
    }
  }
  for (const [field, value] of Object.entries({ published_at: "now()", instagram_media_id: "'fake'", facebook_post_id: "'fake'", error_message: "'fake'", facebook_error: "'fake'" })) {
    it(`blocks browser insertion and mutation of ${field}`, () => {
      expect(() => asUser(admin, insert(`,${field}`, `,${value}`))).toThrow();
      expect(() => asUser(admin, `${draft}; UPDATE posts SET ${field}=${value}`)).toThrow();
    });
  }
  for (const approval of ["approved", "changes_requested", "not_required"]) {
    it(`prevents Social Media changing pending to ${approval}`, () => {
      expect(() => asUser(viewer, `${insert(",approval_status", ",'pending'")}; UPDATE posts SET approval_status='${approval}'`)).toThrow();
    });
  }
  it("blocks approved creation and forged reviewer stamps by Social Media", () => {
    expect(() => asUser(viewer, insert(",approval_status", ",'approved'"))).toThrow();
    expect(() => asUser(viewer, `${draft}; UPDATE posts SET approval_reviewed_by='${admin}'`)).toThrow();
    expect(() => asUser(viewer, `${draft}; UPDATE posts SET approval_reviewed_at=now()`)).toThrow();
  });
  for (const user of [admin, editor]) {
    it(`records actual reviewer and database time for ${user}`, () => {
      expect(asUser(user, `${insert(",approval_status", ",'pending'")}; UPDATE posts SET approval_status='approved', approval_reviewed_by='${viewer}', approval_reviewed_at='2000-01-01' RETURNING approval_reviewed_by='${user}' AND approval_reviewed_at=statement_timestamp()`)).toContain("t");
    });
    it(`allows ${user} requesting changes or waiving review`, () => {
      expect(asUser(user, `${draft}; UPDATE posts SET approval_status='changes_requested' RETURNING approval_status`)).toContain("changes_requested");
      expect(asUser(user, `${insert(",approval_status", ",'pending'")}; UPDATE posts SET approval_status='not_required' RETURNING approval_status`)).toContain("not_required");
    });
  }
  it("allows resubmission and clears stale review stamps", () => {
    expect(sql(`BEGIN; SET LOCAL "request.jwt.claim.role"='service_role'; ${insert(",approval_status,approval_reviewed_by,approval_reviewed_at", `,'changes_requested','${admin}',now()`)};
      SET LOCAL "request.jwt.claim.role"='authenticated'; SET LOCAL "request.jwt.claim.sub"='${viewer}';
      UPDATE posts SET approval_status='pending' RETURNING approval_reviewed_by IS NULL AND approval_reviewed_at IS NULL AND approval_requested_at IS NOT NULL; ROLLBACK;`)).toContain("t");
  });
  for (const approval of ["pending", "changes_requested"]) {
    it(`preserves existing scheduling guard for ${approval}`, () => {
      expect(() => asUser(admin, insert(",status,approval_status", `,'scheduled','${approval}'`))).toThrow();
    });
  }
  it("does not accept absent identity as privileged", () => {
    expect(() => asUser("", draft, "anon")).toThrow();
    expect(() => asUser("", draft)).toThrow();
  });
  it("does not allow a different workspace admin to review", () => {
    expect(() => asUser(admin, `INSERT INTO posts(workspace_id,user_id,approval_status) VALUES('${otherWorkspace}','${admin}','approved')`)).toThrow();
  });
  it("preserves privileged claim, publication, failure and external approval", () => {
    expect(asUser("", `${insert(",status", ",'scheduled'")}; UPDATE posts SET status='processing'; UPDATE posts SET status='published', published_at=now(), instagram_media_id='real'; UPDATE posts SET status='failed', error_message='api failure'; UPDATE posts SET approval_status='approved', approval_reviewed_at=now() RETURNING status || '/' || approval_status`, "service_role")).toContain("failed/approved");
  });
  it("prevents a browser from cancelling a processing claim", () => {
    expect(() => sql(`BEGIN; SET LOCAL "request.jwt.claim.role"='service_role'; ${insert(",status", ",'processing'")};
      SET LOCAL "request.jwt.claim.role"='authenticated'; SET LOCAL "request.jwt.claim.sub"='${admin}'; UPDATE posts SET status='scheduled'; ROLLBACK;`)).toThrow();
  });
});