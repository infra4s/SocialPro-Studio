import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { inviteMember } from "@/lib/api";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { ROLE_LABEL } from "@/lib/format";
import { MemberAccountAccess } from "@/components/member-account-access";


type Role = "admin" | "editor" | "viewer";

function TeamPage() {
  const { data: ws } = useWorkspace();
  const qc = useQueryClient();
  const isAdmin = ws?.role === "admin";
  const canSuspend = isAdmin || ws?.role === "editor";

  const { data: members = [] } = useQuery({
    queryKey: ["members", ws?.workspaceId],
    enabled: !!ws?.workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspace_members")
        .select("*")
        .eq("workspace_id", ws!.workspaceId)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("viewer");
  const { data: invites = [] } = useQuery({
    queryKey: ["invites", ws?.workspaceId],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("workspace_invitations").select("*")
        .eq("workspace_id", ws!.workspaceId).is("accepted_at", null).is("revoked_at", null).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const invite = useMutation({
    mutationFn: (v: { email: string; role: Role }) => inviteMember(v),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["invites"] });
      setInviteEmail("");
      if (r.emailed) toast.success("Convite enviado por e-mail");
      else if (r.inviteUrl) {
        const url = r.inviteUrl;
        const copy = () =>
          navigator.clipboard.writeText(url).then(
            () => toast.success("Link do convite copiado"),
            () => toast.error("Não foi possível copiar. Copie o link manualmente."),
          );
        void copy();
        toast.info("Convite criado. Envie este link para a pessoa (vale uma vez):", {
          description: url,
          duration: Infinity,
          action: { label: "Copiar link", onClick: copy },
        });
      } else toast.warning("Convite criado, mas o e-mail não pôde ser enviado agora. Tente reenviar mais tarde.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("revoke_invitation", { _id: id });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["invites"] }); toast.success("Convite cancelado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const done = (msg: string) => () => {
    qc.invalidateQueries({ queryKey: ["members"] });
    toast.success(msg);
  };
  const fail = (e: Error) => toast.error(e.message);

  const changeRole = useMutation({
    mutationFn: async ({ id, role }: { id: string; role: Role }) => {
      const { error } = await supabase.rpc("set_member_role", { _member_id: id, _role: role });
      if (error) throw error;
    },
    onSuccess: done("Função atualizada"),
    onError: fail,
  });
  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "active" | "suspended" }) => {
      const { error } = await supabase.rpc("set_member_status", { _member_id: id, _status: status });
      if (error) throw error;
    },
    onSuccess: done("Status atualizado"),
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("remove_member", { _member_id: id });
      if (error) throw error;
    },
    onSuccess: done("Usuário excluído da equipe"),
    onError: fail,
  });

  if (ws && !canSuspend) {
    return (
      <AppShell title="Equipe">
        <div className="panel p-6 text-sm text-muted-foreground">Acesso negado. Somente administradores e gestores gerenciam a equipe.</div>
      </AppShell>
    );
  }

  return (
    <AppShell title={`Equipe ${ws?.workspaceName ?? ""}`}>
      {isAdmin && (
        <div className="panel mb-4 space-y-3 p-4">
          <p className="text-sm font-semibold">Convidar usuário</p>
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); invite.mutate({ email: inviteEmail, role: inviteRole }); }}>
            <Input type="email" required placeholder="email@empresa.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="sm:flex-1" />
            <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as Role)}>
              <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(ROLE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button type="submit" disabled={invite.isPending}>Enviar convite</Button>
          </form>
          {invites.length > 0 && (
            <ul className="divide-y divide-border text-sm">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 truncate">{i.email}</span>
                  <span className="text-xs text-muted-foreground">{ROLE_LABEL[i.role]} · convite pendente</span>
                  <Button size="sm" variant="outline" disabled={invite.isPending} onClick={() => invite.mutate({ email: i.email, role: i.role })}>Reenviar</Button>
                  <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate(i.id)}>Cancelar</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">E-mail</th>
              <th className="px-4 py-3">Função</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {members.map((m) => {
              const self = m.user_id === ws?.userId;
              const suspended = m.status === "suspended";
              const canToggle = !self && (isAdmin || m.role !== "admin");
              return (
                <tr key={m.id}>
                  <td className="px-4 py-3">{m.name ?? "—"}{self && <span className="ml-2 text-xs text-muted-foreground">(você)</span>}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    <div>{m.email ?? "—"}</div>
                    {m.role === "viewer" && ws && <div className="mt-2"><MemberAccountAccess memberId={m.id} name={m.name ?? m.email ?? "usuário"} workspaceId={ws.workspaceId} /></div>}
                    {m.role !== "viewer" && <p className="mt-1 text-xs">Todas as contas</p>}
                  </td>
                  <td className="px-4 py-3">
                    {isAdmin ? (
                      <Select value={m.role} onValueChange={(v) => changeRole.mutate({ id: m.id, role: v as Role })}>
                        <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(ROLE_LABEL).map(([k, v]) => (
                            <SelectItem key={k} value={k}>{v}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      ROLE_LABEL[m.role]
                    )}
                  </td>
                  <td className={suspended ? "px-4 py-3 text-destructive" : "px-4 py-3 text-muted-foreground"}>
                    {suspended ? "Suspenso" : "Ativo"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {canToggle && (
                        <Button size="sm" variant="outline" disabled={setStatus.isPending}
                          onClick={() => setStatus.mutate({ id: m.id, status: suspended ? "active" : "suspended" })}>
                          {suspended ? "Reativar" : "Suspender"}
                        </Button>
                      )}
                      {isAdmin && !self && (
                        <Button size="sm" variant="destructive" disabled={remove.isPending}
                          onClick={() => { if (confirm(`Excluir ${m.email ?? "este usuário"} da equipe? O acesso será bloqueado.`)) remove.mutate(m.id); }}>
                          Excluir
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Administrador: acesso total, convida e exclui usuários e contas. Gestor: suspende usuários, adiciona e remove contas do Instagram. Social Media: cria e agenda publicações e vê as contas ativas.
      </p>
    </AppShell>
  );
}

export default TeamPage;
