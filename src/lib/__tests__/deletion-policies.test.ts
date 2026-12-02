// Real policies against disposable PostgreSQL only, never production data.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
const workspace = "10000000-0000-0000-0000-000000000001";
const foreign = "10000000-0000-0000-0000-000000000002";
const author = "20000000-0000-0000-0000-000000000001";
const other = "20000000-0000-0000-0000-000000000002";
const admin = "20000000-0000-0000-0000-000000000003";
const editor = "20000000-0000-0000-0000-000000000004";
const suspended = "20000000-0000-0000-0000-000000000005";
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
function deleted(user: string, table: string, setup: string) {
  return sql(`BEGIN; ${setup}; SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub"='${user}';
    WITH removed AS (DELETE FROM ${table} RETURNING *) SELECT count(*) FROM removed; ROLLBACK;`).split("\n").includes("1");
}
beforeAll(() => {
  directory = mkdtempSync(resolve(tmpdir(), "delete-policies-")); chmodSync(directory, 0o777);
  port = String(55000 + Math.floor(Math.random() * 5000));
  pg("initdb", ["-D", `${directory}/data`, "-U", "runner", "--auth=trust", "--no-locale"]);
  pg("pg_ctl", ["-D", `${directory}/data`, "-l", `${directory}/server.log`, "-o", `-k ${directory} -p ${port} -h ''`, "-w", "start"]); started = true;
  sql(`CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE workspace_members(workspace_id uuid,user_id uuid,role text,status text DEFAULT 'active');
    INSERT INTO workspace_members VALUES ('${workspace}','${author}','viewer','active'),('${workspace}','${other}','viewer','active'),('${workspace}','${admin}','admin','active'),('${workspace}','${editor}','editor','active'),('${workspace}','${suspended}','admin','suspended');
    CREATE FUNCTION public.is_workspace_member(w uuid,u uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM workspace_members WHERE workspace_id=w AND user_id=u AND status='active') $$;
    CREATE FUNCTION public.has_workspace_role(w uuid,u uuid,r text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM workspace_members WHERE workspace_id=w AND user_id=u AND role=r AND status='active') $$;
    CREATE FUNCTION storage.foldername(n text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array(n,'/') $$;
    CREATE TABLE posts(id int PRIMARY KEY,workspace_id uuid,user_id uuid,status text,approval_status text);
    CREATE TABLE post_media(id int,post_id int REFERENCES posts ON DELETE CASCADE);
    CREATE TABLE media_assets(id int,workspace_id uuid,user_id uuid);
    CREATE TABLE storage.objects(id int,bucket_id text,name text,owner uuid,owner_id text);
    GRANT USAGE ON SCHEMA public,auth,storage TO authenticated;
    GRANT SELECT,INSERT,DELETE ON posts,post_media,media_assets,storage.objects TO authenticated;
    ALTER TABLE posts ENABLE ROW LEVEL SECURITY; ALTER TABLE post_media ENABLE ROW LEVEL SECURITY; ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY; ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "posts read" ON posts FOR SELECT TO authenticated USING(is_workspace_member(workspace_id,auth.uid()));
    CREATE POLICY "posts delete" ON posts FOR DELETE TO authenticated USING(is_workspace_member(workspace_id,auth.uid()));
    CREATE POLICY "post media read" ON post_media FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM posts p WHERE p.id=post_id AND is_workspace_member(p.workspace_id,auth.uid())));
    CREATE POLICY "post media delete" ON post_media FOR DELETE TO authenticated USING(true);
    CREATE POLICY "media read" ON media_assets FOR SELECT TO authenticated USING(is_workspace_member(workspace_id,auth.uid()));
    CREATE POLICY "media delete" ON media_assets FOR DELETE TO authenticated USING(true);
    CREATE POLICY "media insert" ON media_assets FOR INSERT TO authenticated WITH CHECK(is_workspace_member(workspace_id,auth.uid()));
    CREATE POLICY "media read" ON storage.objects FOR SELECT TO authenticated USING(bucket_id='media' AND is_workspace_member((storage.foldername(name))[1]::uuid,auth.uid()));
    CREATE POLICY "media delete" ON storage.objects FOR DELETE TO authenticated USING(true);`);
  sql(readFileSync(resolve("supabase/migrations/20260101000018_0018_restrict_post_and_media_deletion.sql"), "utf8"));
}, 30000);
afterAll(() => { if (started) pg("pg_ctl", ["-D", `${directory}/data`, "-m", "immediate", "-w", "stop"]); if (directory) rmSync(directory, { recursive: true, force: true }); });
const post = (status = "draft", org = workspace, approval = "not_required") => `INSERT INTO posts VALUES(1,'${org}','${author}','${status}','${approval}')`;
describe("Deletion RLS", () => {
  it("allows author draft deletion", () => expect(deleted(author,"posts",post())).toBe(true));
  it("allows author pending-review draft deletion", () => expect(deleted(author,"posts",post("draft",workspace,"pending"))).toBe(true));
  it.each(["scheduled","processing","published","failed"])("blocks author deleting %s", status => expect(deleted(author,"posts",post(status))).toBe(false));
  it("blocks another Social Media deleting a draft", () => expect(deleted(other,"posts",post())).toBe(false));
  for (const user of [admin,editor]) {
    it.each(["draft","scheduled","processing","published","failed"])(`${user} deletes %s`, status => expect(deleted(user,"posts",post(status))).toBe(true));
  }
  for (const [table, setup] of [
    ["post_media",`${post()}; INSERT INTO post_media VALUES(1,1)`],
    ["media_assets",`INSERT INTO media_assets VALUES(1,'${workspace}','${author}')`],
    ["storage.objects",`INSERT INTO storage.objects VALUES(1,'media','${workspace}/file.jpg',NULL,'${author}')`],
  ] as [string, string][]) {
    for (const user of [author,admin,editor]) it(`${user} can delete ${table}`, () => expect(deleted(user,table,setup)).toBe(true));
    for (const user of [other,suspended]) it(`${user} cannot delete ${table}`, () => expect(deleted(user,table,setup)).toBe(false));
  }
  it("blocks suspended admin deleting posts", () => expect(deleted(suspended,"posts",post())).toBe(false));
  it("blocks admin deleting a foreign workspace post", () => expect(deleted(admin,"posts",post("draft",foreign))).toBe(false));
  it("blocks foreign workspace library deletion", () => expect(deleted(admin,"media_assets",`INSERT INTO media_assets VALUES(1,'${foreign}','${author}')`)).toBe(false));
  it("blocks foreign workspace file deletion even for the uploader", () => expect(deleted(author,"storage.objects",`INSERT INTO storage.objects VALUES(1,'media','${foreign}/file.jpg',NULL,'${author}')`)).toBe(false));
  it("supports legacy storage owner without owner_id", () => expect(deleted(author,"storage.objects",`INSERT INTO storage.objects VALUES(1,'media','${workspace}/file.jpg','${author}',NULL)`)).toBe(true));
  it("blocks ownerless file deletion by Social Media", () => expect(deleted(author,"storage.objects",`INSERT INTO storage.objects VALUES(1,'media','${workspace}/file.jpg',NULL,NULL)`)).toBe(false));
  it("blocks forged library uploader", () => expect(() => sql(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub"='${other}'; INSERT INTO media_assets VALUES(1,'${workspace}','${author}'); ROLLBACK;`)).toThrow(/row-level security/));
  it("allows library insertion with authenticated uploader", () => expect(sql(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub"='${author}'; INSERT INTO media_assets VALUES(1,'${workspace}','${author}') RETURNING user_id; ROLLBACK;`)).toContain(author));
  it("preserves attachment cascade when an admin deletes a post", () => expect(sql(`BEGIN; ${post()}; INSERT INTO post_media VALUES(1,1); SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub"='${admin}'; DELETE FROM posts; SELECT count(*) FROM post_media; ROLLBACK;`).split("\n")).toContain("0"));
});