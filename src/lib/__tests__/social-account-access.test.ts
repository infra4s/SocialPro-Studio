// Real migration on disposable PostgreSQL only. No production mutations.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
const ws="10000000-0000-0000-0000-000000000001", foreign="10000000-0000-0000-0000-000000000002";
const viewer="20000000-0000-0000-0000-000000000001", admin="20000000-0000-0000-0000-000000000002", editor="20000000-0000-0000-0000-000000000003", suspended="20000000-0000-0000-0000-000000000004", fresh="20000000-0000-0000-0000-000000000005";
const account="30000000-0000-0000-0000-000000000001", foreignAccount="30000000-0000-0000-0000-000000000002", newAccount="30000000-0000-0000-0000-000000000003";
const member="40000000-0000-0000-0000-000000000001", freshMember="40000000-0000-0000-0000-000000000005";
let directory="", port="", started=false;
function pg(command:string,args:string[]) {return process.getuid?.()===0?execFileSync("setpriv",["--reuid=1000","--regid=1000","--clear-groups",command,...args],{encoding:"utf8",stdio:"pipe"}):execFileSync(command,args,{encoding:"utf8",stdio:"pipe"});}
function sql(input:string){return execFileSync("psql",["-X","-v","ON_ERROR_STOP=1","-At"],{input,encoding:"utf8",stdio:"pipe",env:{...process.env,PGHOST:directory,PGPORT:port,PGDATABASE:"postgres",PGUSER:"runner",PGPASSWORD:"",PGSSLMODE:"disable"}}).trim();}
function asUser(user:string,query:string){return sql(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.role"='authenticated'; SET LOCAL "request.jwt.claim.sub"='${user}'; ${query}; ROLLBACK;`);}
const grant=(ids:string[])=>`SELECT set_instagram_account_access('${member}',ARRAY[${ids.map(id=>`'${id}'::uuid`).join(',')}]::uuid[])`;
beforeAll(()=>{
 directory=mkdtempSync(resolve(tmpdir(),"social-account-access-"));chmodSync(directory,0o777);port=String(55000+Math.floor(Math.random()*5000));
 pg("initdb",["-D",`${directory}/data`,"-U","runner","--auth=trust","--no-locale"]);
 pg("pg_ctl",["-D",`${directory}/data`,"-l",`${directory}/server.log`,"-o",`-k ${directory} -p ${port} -h ''`,"-w","start"]);started=true;
 sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT current_setting('request.jwt.claim.role',true)$$;
 CREATE TYPE post_status AS ENUM('draft','scheduled','processing','published','failed');
 CREATE TABLE workspace_members(id uuid PRIMARY KEY,workspace_id uuid,user_id uuid,role text,status text);
 INSERT INTO workspace_members VALUES
 ('${member}','${ws}','${viewer}','viewer','active'),('40000000-0000-0000-0000-000000000002','${ws}','${admin}','admin','active'),('40000000-0000-0000-0000-000000000003','${ws}','${editor}','editor','active'),('40000000-0000-0000-0000-000000000004','${ws}','${suspended}','admin','suspended');
 CREATE FUNCTION is_workspace_member(w uuid,u uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$SELECT EXISTS(SELECT 1 FROM workspace_members WHERE workspace_id=w AND user_id=u AND status='active')$$;
 CREATE FUNCTION has_workspace_role(w uuid,u uuid,r text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$SELECT EXISTS(SELECT 1 FROM workspace_members WHERE workspace_id=w AND user_id=u AND status='active' AND role=r)$$;
 CREATE TABLE instagram_accounts(id uuid PRIMARY KEY,workspace_id uuid);
 INSERT INTO instagram_accounts VALUES('${account}','${ws}'),('${foreignAccount}','${foreign}');
 CREATE TABLE posts(id int PRIMARY KEY,workspace_id uuid,user_id uuid,instagram_account_id uuid REFERENCES instagram_accounts(id),status post_status DEFAULT 'draft',caption text DEFAULT 'Original');
 INSERT INTO posts VALUES(1,'${ws}','${viewer}','${account}','draft','Original'),(2,'${foreign}','${viewer}','${foreignAccount}','draft','Foreign'),(3,'${ws}','${viewer}',NULL,'draft','Unassigned'),(4,'${ws}','${admin}',NULL,'draft','Other unassigned');
 CREATE TABLE post_media(id int PRIMARY KEY,post_id int,media_url text);
 CREATE TABLE post_comments(id int PRIMARY KEY,post_id int,workspace_id uuid,user_id uuid,body text);
 CREATE TABLE post_versions(id int PRIMARY KEY,post_id int,workspace_id uuid,user_id uuid,caption text);
 CREATE TABLE notifications(id int PRIMARY KEY,post_id int,workspace_id uuid,user_id uuid,read_at timestamptz);
 INSERT INTO post_media VALUES(1,1,'media'),(2,2,'foreign');
 INSERT INTO post_comments VALUES(1,1,'${ws}','${viewer}','Comment'),(2,2,'${foreign}','${viewer}','Foreign');
 INSERT INTO post_versions VALUES(1,1,'${ws}','${viewer}','Version'),(2,2,'${foreign}','${viewer}','Foreign');
 INSERT INTO notifications VALUES(1,1,'${ws}','${viewer}',NULL),(2,2,'${foreign}','${viewer}',NULL);
 GRANT USAGE ON SCHEMA public,auth TO authenticated,service_role;
 GRANT SELECT ON workspace_members TO authenticated;
 GRANT SELECT,INSERT,UPDATE,DELETE ON instagram_accounts,posts,post_media,post_comments,post_versions,notifications TO authenticated;
 ALTER TABLE instagram_accounts ENABLE ROW LEVEL SECURITY; CREATE POLICY base ON instagram_accounts FOR ALL TO authenticated USING(is_workspace_member(workspace_id,auth.uid())) WITH CHECK(is_workspace_member(workspace_id,auth.uid()));
 ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
 CREATE POLICY base_read ON posts FOR SELECT TO authenticated USING(is_workspace_member(workspace_id,auth.uid()));
 CREATE POLICY base_update ON posts FOR UPDATE TO authenticated USING(is_workspace_member(workspace_id,auth.uid())) WITH CHECK(is_workspace_member(workspace_id,auth.uid()));
 CREATE POLICY base_insert ON posts FOR INSERT TO authenticated WITH CHECK(is_workspace_member(workspace_id,auth.uid()) AND user_id=auth.uid());
 CREATE POLICY base_delete ON posts FOR DELETE TO authenticated USING(is_workspace_member(workspace_id,auth.uid()) AND (has_workspace_role(workspace_id,auth.uid(),'admin') OR has_workspace_role(workspace_id,auth.uid(),'editor') OR (user_id=auth.uid() AND status='draft')));
 ALTER TABLE post_media ENABLE ROW LEVEL SECURITY; CREATE POLICY base ON post_media FOR ALL TO authenticated USING(EXISTS(SELECT 1 FROM posts WHERE id=post_id)) WITH CHECK(EXISTS(SELECT 1 FROM posts WHERE id=post_id));
 ALTER TABLE post_comments ENABLE ROW LEVEL SECURITY; CREATE POLICY base ON post_comments FOR ALL TO authenticated USING(is_workspace_member(workspace_id,auth.uid())) WITH CHECK(is_workspace_member(workspace_id,auth.uid()) AND user_id=auth.uid());
 ALTER TABLE post_versions ENABLE ROW LEVEL SECURITY; CREATE POLICY base ON post_versions FOR ALL TO authenticated USING(is_workspace_member(workspace_id,auth.uid())) WITH CHECK(is_workspace_member(workspace_id,auth.uid()) AND user_id=auth.uid());
 ALTER TABLE notifications ENABLE ROW LEVEL SECURITY; CREATE POLICY base ON notifications FOR ALL TO authenticated USING(user_id=auth.uid() AND is_workspace_member(workspace_id,auth.uid())) WITH CHECK(user_id=auth.uid() AND is_workspace_member(workspace_id,auth.uid()));`);
 sql(readFileSync(resolve('supabase/migrations/20260101000021_0021_enforce_social_account_access.sql'),'utf8'));
 sql(`INSERT INTO workspace_members VALUES('${freshMember}','${ws}','${fresh}','viewer','active'); INSERT INTO instagram_accounts VALUES('${newAccount}','${ws}'); INSERT INTO posts VALUES(5,'${ws}','${viewer}','${newAccount}','draft','New account');`);
},30000);
afterAll(()=>{if(started)pg('pg_ctl',['-D',`${directory}/data`,'-m','immediate','-w','stop']);if(directory)rmSync(directory,{recursive:true,force:true});});
describe('Account access: explicit grants, preserved access and workspace boundaries',()=>{
 it('preserves existing viewer access to existing workspace accounts only',()=>{expect(sql(`SELECT count(*) FROM instagram_account_access WHERE member_id='${member}'`)).toBe('1');expect(asUser(viewer,`SELECT can_access_instagram_account('${account}',auth.uid())`)).toContain('t');expect(asUser(viewer,`SELECT can_access_instagram_account('${foreignAccount}',auth.uid())`)).toContain('f');});
 it('new Social Media receives no account access',()=>{expect(asUser(fresh,'SELECT count(*) FROM instagram_accounts')).toContain('0');expect(asUser(fresh,'SELECT count(*) FROM posts')).toContain('0');});
 it('new accounts are not automatically granted to current Social Media',()=>expect(asUser(viewer,`SELECT count(*) FROM instagram_accounts WHERE id='${newAccount}'`)).toContain('0'));
 for(const user of [admin,editor]){
  it(`all own workspace accounts are available to ${user}`,()=>{expect(asUser(user,'SELECT count(*) FROM instagram_accounts')).toContain('2');expect(asUser(user,'SELECT count(*) FROM posts')).toContain('4');});
  it(`allows ${user} to grant and revoke access`,()=>{expect(asUser(user,`${grant([account,newAccount])}; SELECT count(*) FROM instagram_account_access WHERE member_id='${member}'`)).toContain('2');expect(asUser(user,`${grant([])}; SELECT count(*) FROM instagram_account_access WHERE member_id='${member}'`)).toContain('0');});
  it(`rejects foreign/nonexistent account grants by ${user}`,()=>{expect(()=>asUser(user,grant([foreignAccount]))).toThrow(/organização do usuário/);expect(()=>asUser(user,grant(['30000000-0000-0000-0000-000000000099']))).toThrow(/organização do usuário/);});
  it(`cannot assign accounts to foreign members as ${user}`,()=>expect(()=>asUser(user,`SELECT set_instagram_account_access('40000000-0000-0000-0000-000000000099','{}')`)).toThrow(/Somente administradores/));
 }
 for(const user of [viewer,fresh,suspended,'']) it(`cannot manage grants as ${user}`,()=>expect(()=>asUser(user,grant([]))).toThrow(/Somente administradores/));
 it('rejects grants to inherited administrator access',()=>expect(()=>asUser(admin,`SELECT set_instagram_account_access('40000000-0000-0000-0000-000000000002',ARRAY['${account}'::uuid])`)).toThrow(/já acessam/));
 it('deduplicates granted accounts and handles clearing atomically',()=>expect(asUser(admin,`${grant([account,account])}; SELECT count(*) FROM instagram_account_access WHERE member_id='${member}'`)).toContain('1'));
 it('blocks direct browser grant inserts and deletes',()=>{expect(()=>asUser(admin,`INSERT INTO instagram_account_access VALUES('${newAccount}','${member}',now())`)).toThrow(/permission denied/);expect(()=>asUser(admin,`DELETE FROM instagram_account_access WHERE member_id='${member}'`)).toThrow(/permission denied/);});
 it('hides account-linked posts after revocation, including authors own posts',()=>expect(sql(`BEGIN; DELETE FROM instagram_account_access WHERE member_id='${member}'; SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub"='${viewer}'; SELECT count(*) FROM posts WHERE id=1; ROLLBACK;`)).toContain('0'));
 it('author can still save own account-less draft but cannot schedule it',()=>{expect(asUser(viewer,'SELECT count(*) FROM posts WHERE id=3')).toContain('1');expect(()=>asUser(viewer,"UPDATE posts SET status='scheduled' WHERE id=3")).toThrow(/row-level security/);expect(asUser(viewer,'SELECT count(*) FROM posts WHERE id=4')).toContain('0');});
 it('blocks post creation/reassignment to ungranted accounts',()=>{expect(()=>asUser(viewer,`INSERT INTO posts(id,workspace_id,user_id,instagram_account_id) VALUES(9,'${ws}','${viewer}','${newAccount}')`)).toThrow(/row-level security/);expect(()=>asUser(viewer,`UPDATE posts SET instagram_account_id='${newAccount}' WHERE id=1`)).toThrow(/row-level security/);});
 it('preserves authorized creation, editing and scheduling',()=>{expect(asUser(viewer,`INSERT INTO posts(id,workspace_id,user_id,instagram_account_id) VALUES(9,'${ws}','${viewer}','${account}'); UPDATE posts SET caption='Edited',status='scheduled' WHERE id=9 RETURNING caption,status`)).toContain('Edited|scheduled');});
 for(const table of ['post_media','post_comments','post_versions','notifications']) {
  it(`hides ${table} when account access is revoked`,()=>{expect(asUser(viewer,`SELECT count(*) FROM ${table}`)).toContain('1');expect(sql(`BEGIN; DELETE FROM instagram_account_access WHERE member_id='${member}'; SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub"='${viewer}'; SELECT count(*) FROM ${table}; ROLLBACK;`)).toContain('0');});
 }
 it('prevents cross-workspace comments and version spoofing',()=>{for(const table of ['post_comments','post_versions']){const field=table==='post_comments'?'body':'caption';expect(()=>asUser(viewer,`INSERT INTO ${table}(id,post_id,workspace_id,user_id,${field}) VALUES(9,2,'${ws}','${viewer}','Spoofed')`)).toThrow(/row-level security/);}});
 it('prevents media insertion on inaccessible posts',()=>expect(()=>asUser(viewer,"INSERT INTO post_media VALUES(9,5,'spoofed')")).toThrow(/row-level security/));
 it('suspension blocks all account/post access even with grants',()=>expect(asUser(suspended,'SELECT count(*) FROM posts')).toContain('0'));
 it('revoked authors cannot delete hidden drafts',()=>expect(sql(`BEGIN; DELETE FROM instagram_account_access WHERE member_id='${member}'; SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub"='${viewer}'; WITH changed AS(DELETE FROM posts WHERE id=1 RETURNING id) SELECT count(*) FROM changed; ROLLBACK;`)).toContain('0'));
 it('deleting membership removes stale grants',()=>expect(sql(`BEGIN; DELETE FROM workspace_members WHERE id='${member}'; SELECT count(*) FROM instagram_account_access WHERE member_id='${member}'; ROLLBACK;`)).toContain('0'));
});
