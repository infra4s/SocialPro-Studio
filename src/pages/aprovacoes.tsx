import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useApproval } from "@/hooks/use-approval";
import { cn } from "@/lib/utils";


const SearchSchema = z.object({ u: z.string().optional(), a: z.enum(["approve", "reject"]).optional() }).catch({});

const TABS = [
  { k: "pending", l: "Pendentes" },
  { k: "approved", l: "Aprovados" },
  { k: "rejected", l: "Rejeitados" },
] as const;

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR") : "—");

function ApprovalsPage() {
  const { data: me } = useApproval();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = SearchSchema.parse({
    u: searchParams.get("u") ?? undefined,
    a: searchParams.get("a") ?? undefined,
  });
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]["k"]>("pending");
  const handled = useRef(false);

  const { data: rows = [] } = useQuery({
    queryKey: ["account-approvals"],
    enabled: !!me?.isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("account_approvals").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const review = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "approved" | "rejected" }) => {
      const { error } = await supabase.rpc("review_account", { _user_id: id, _status: status });
      if (error) throw error;
      return status;
    },
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["account-approvals"] });
      toast.success(s === "approved" ? "Usuário aprovado" : "Usuário rejeitado");
    },
    onError: (e: Error) => toast.error(e.message === "forbidden" ? "Acesso negado" : e.message),
  });

  // Action links from the notification e-mail: executed only after the admin is signed in
  useEffect(() => {
    if (handled.current || !me?.isAdmin || !search.u || !search.a) return;
    handled.current = true;
    review.mutate({ id: search.u, status: search.a === "approve" ? "approved" : "rejected" });
    setSearchParams({}, { replace: true });
  }, [me?.isAdmin, search.u, search.a]); // eslint-disable-line react-hooks/exhaustive-deps

  if (me && !me.isAdmin) {
    return (
      <AppShell title="Aprovação de usuários">
        <div className="panel p-6 text-sm text-muted-foreground">Acesso negado. Somente o administrador pode aprovar usuários.</div>
      </AppShell>
    );
  }

  const list = rows.filter((r) => r.status === tab);

  return (
    <AppShell title="Aprovação de usuários">
      <div className="mb-4 flex gap-2">
        {TABS.map((t) => (
          <Button key={t.k} size="sm" variant={tab === t.k ? "default" : "outline"} onClick={() => setTab(t.k)}>
            {t.l} ({rows.filter((r) => r.status === t.k).length})
          </Button>
        ))}
      </div>
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">E-mail</th>
              <th className="px-4 py-3">Cadastro</th>
              <th className="px-4 py-3">Revisão</th>
              <th className="px-4 py-3">Responsável</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {list.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">Nenhum usuário nesta lista.</td></tr>
            )}
            {list.map((r) => (
              <tr key={r.user_id}>
                <td className="px-4 py-3">{r.name ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">{r.email}</td>
                <td className="px-4 py-3">{fmt(r.created_at)}</td>
                <td className="px-4 py-3">{fmt(r.reviewed_at)}</td>
                <td className="px-4 py-3 text-muted-foreground">{r.reviewed_by_email ?? "—"}</td>
                <td className="px-4 py-3">
                  <div className={cn("flex justify-end gap-2")}>
                    {r.status !== "approved" && (
                      <Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ id: r.user_id, status: "approved" })}>Aprovar</Button>
                    )}
                    {r.status !== "rejected" && (
                      <Button size="sm" variant="outline" disabled={review.isPending} onClick={() => review.mutate({ id: r.user_id, status: "rejected" })}>Rejeitar</Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}

export default ApprovalsPage;
