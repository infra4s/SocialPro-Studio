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
function asUser(user: string, query: string, privileged = false) {
  return sql(`BEGIN; SET LOCAL "request.jwt.claim.role"='${privileged ? 'service_role' : 'authenticated'}'; SET LOCAL "request.jwt.claim.sub"='${user}'; ${privileged ? '' : 'SET LOCAL ROLE authenticated;'} ${query}; ROLLBACK;`);
}
beforeAll(() => {
  directory = mkdtempSync(resolve(tmpdir(), "account-policies-")); chmodSync(directory, 0o777);
  port = String(55000 + Math.floor(Math.random() * 5000));
  pg("initdb", ["-D", `${directory}/data`, "-U", "runner", "--auth=trust", "--no-locale"]);
  pg("pg_ctl", ["-D", `${directory}/data`, "-l", `${directory}/server.log`, "-o", `-k ${directory} -p ${port} -h ''`, "-w", "start"]); started = true;
  sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
    CREATE TABLE workspace_members(workspace_id uuid,user_id uuid,role text,status text);
    INSERT INTO workspace_members VALUES ('${workspace}','${author}','viewer','active'),('${workspace}','${admin}','admin','active'),('${workspace}','${editor}','editor','active'),('${workspace}','${suspended}','admin','suspended');
    CREATE FUNCTION public.has_workspace_role(w uuid,u uuid,r text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM workspace_members WHERE workspace_id=w AND user_id=u AND role=r AND status='active') $$;
    CREATE TABLE clients(id int PRIMARY KEY,workspace_id uuid,name text,logo_url text,status text DEFAULT 'active');
    INSERT INTO clients VALUES(1,'${workspace}','Client',NULL,'active'),(2,'${foreign}','Foreign',NULL,'active');
    CREATE TABLE instagram_accounts(id int PRIMARY KEY,workspace_id uuid,client_id int REFERENCES clients ON DELETE SET NULL,
      instagram_user_id text,username text,name text,profile_picture text,auth_provider text,permissions text[],connection_status text,
      token_expires_at timestamptz,facebook_page_id text,facebook_page_name text,connected_at timestamptz,last_sync_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
    INSERT INTO instagram_accounts(id,workspace_id,client_id,instagram_user_id,username,auth_provider,permissions,connection_status) VALUES(1,'${workspace}',1,'ig','user','instagram','{}','connected');
    GRANT USAGE ON SCHEMA public,auth TO authenticated;
    GRANT SELECT,INSERT,UPDATE,DELETE ON clients,instagram_accounts TO authenticated;
    ALTER TABLE clients ENABLE ROW LEVEL SECURITY; ALTER TABLE instagram_accounts ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "ig read" ON instagram_accounts FOR SELECT TO authenticated USING(workspace_id='${workspace}');
    CREATE POLICY "ig insert" ON instagram_accounts FOR INSERT TO authenticated WITH CHECK(true);
    CREATE POLICY "ig update" ON instagram_accounts FOR UPDATE TO authenticated USING(true);
    CREATE POLICY "clients read" ON clients FOR SELECT TO authenticated USING(workspace_id='${workspace}');
    CREATE POLICY "clients insert" ON clients FOR INSERT TO authenticated WITH CHECK(true);
    CREATE POLICY "clients update" ON clients FOR UPDATE TO authenticated USING(true);`);
  sql(readFileSync(resolve("supabase/migrations/20260101000019_0019_protect_instagram_connection_and_client_tenancy.sql"), "utf8"));
},30000);
afterAll(() => { if(started) pg("pg_ctl",["-D",`${directory}/data`,"-m","immediate","-w","stop"]); if(directory) rmSync(directory,{recursive:true,force:true}); });

describe("Connection metadata and client tenancy", () => {
  for(const user of [admin,editor]) {
    for(const [field,value] of Object.entries({instagram_user_id:"'fake'",username:"'fake'",name:"'fake'",profile_picture:"'fake'",auth_provider:"'facebook'",permissions:"ARRAY['fake']",connection_status:"'disconnected'",token_expires_at:"now()",facebook_page_id:"'fake'",facebook_page_name:"'fake'",connected_at:"now()",last_sync_at:"now()",created_at:"'2000-01-01'"})) {
      it(`blocks ${field} browser writes by ${user}`,()=>expect(()=>asUser(user,`UPDATE instagram_accounts SET ${field}=${value} WHERE id=1`)).toThrow(/Dados de conexão/));
    }
    it(`blocks browser account creation by ${user}`,()=>expect(()=>asUser(user,`INSERT INTO instagram_accounts(id,workspace_id,username) VALUES(3,'${workspace}','fake')`)).toThrow());
    it(`allows ordinary client creation and edits by ${user}`,()=> {
      expect(asUser(user,`INSERT INTO clients(id,workspace_id,name) VALUES(3,'${workspace}','New') RETURNING name`)).toContain('New');
      expect(asUser(user,`UPDATE clients SET name='Edited',logo_url='logo' WHERE id=1 RETURNING name`)).toContain('Edited');
    });
    it(`allows client unlinking and same-workspace relinking by ${user}`,()=>expect(asUser(user,`UPDATE instagram_accounts SET client_id=NULL WHERE id=1; UPDATE instagram_accounts SET client_id=1 WHERE id=1 RETURNING client_id`)).toContain('1'));
    it(`rejects foreign client assignments by ${user}`,()=>expect(()=>asUser(user,`UPDATE instagram_accounts SET client_id=2 WHERE id=1`)).toThrow(/mesma organização/));
    for(const table of ['clients','instagram_accounts']) {
      it(`blocks ${table} workspace moves by ${user}`,()=>expect(()=>asUser(user,`UPDATE ${table} SET workspace_id='${foreign}' WHERE id=1`)).toThrow(/organização/));
      it(`blocks ${table} identity changes by ${user}`,()=>expect(()=>asUser(user,`UPDATE ${table} SET id=3 WHERE id=1`)).toThrow(/identidade/));
    }
  }
  for(const user of [author,suspended]) {
    it(`blocks client creation for ${user}`,()=>expect(()=>asUser(user,`INSERT INTO clients(id,workspace_id,name) VALUES(3,'${workspace}','New')`)).toThrow(/row-level security/));
    it(`filters account and client updates for ${user}`,()=> {
      expect(asUser(user,`WITH changed AS(UPDATE clients SET name='fake' WHERE id=1 RETURNING *) SELECT count(*) FROM changed`)).toContain('0');
      expect(asUser(user,`WITH changed AS(UPDATE instagram_accounts SET client_id=NULL WHERE id=1 RETURNING *) SELECT count(*) FROM changed`)).toContain('0');
    });
  }
  it('preserves official connect, sync and disconnect writes',()=> {
    expect(asUser('',`INSERT INTO instagram_accounts(id,workspace_id,client_id,username) VALUES(3,'${workspace}',1,'official'); UPDATE instagram_accounts SET connection_status='connected',permissions=ARRAY['instagram_business_basic'],token_expires_at=now() WHERE id=3; UPDATE instagram_accounts SET connection_status='disconnected' WHERE id=3 RETURNING connection_status`,true)).toContain('disconnected');
  });
  it('blocks service role from assigning a foreign client',()=>expect(()=>asUser('',`INSERT INTO instagram_accounts(id,workspace_id,client_id,username) VALUES(3,'${workspace}',2,'official')`,true)).toThrow(/mesma organização/));
  it('blocks service role moving account or client workspaces',()=> {
    for(const table of ['instagram_accounts','clients']) expect(()=>asUser('',`UPDATE ${table} SET workspace_id='${foreign}' WHERE id=1`,true)).toThrow(/organização/);
  });
  it('preserves client delete unlink cascade',()=>expect(asUser('',`DELETE FROM clients WHERE id=1; SELECT client_id IS NULL FROM instagram_accounts WHERE id=1`,true)).toContain('t'));
  it('blocks foreign client creation through RLS',()=>expect(()=>asUser(admin,`INSERT INTO clients(id,workspace_id,name) VALUES(3,'${foreign}','Foreign')`)).toThrow(/row-level security/));
  it('does not treat missing identity as authority',()=>expect(asUser('',`WITH changed AS(UPDATE instagram_accounts SET client_id=NULL WHERE id=1 RETURNING *) SELECT count(*) FROM changed`)).toContain('0'));
});
