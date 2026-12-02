import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UsersRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAccounts } from "@/hooks/use-posts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function MemberAccountAccess({ memberId, name, workspaceId }: { memberId: string; name: string; workspaceId: string }) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<string[] | null>(null);
  const qc = useQueryClient();
  const { data: accounts = [] } = useAccounts(workspaceId);
  const grants = useQuery({
    queryKey: ["account-access", workspaceId, memberId], enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("instagram_account_access").select("account_id").eq("member_id", memberId);
      if (error) throw error;
      return data.map((g) => g.account_id);
    },
  });
  const chosen = selection ?? grants.data ?? [];
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("set_instagram_account_access", { _member_id: memberId, _account_ids: chosen });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all(["account-access", "accounts", "posts", "post-versions", "notifications"].map((key) => qc.invalidateQueries({ queryKey: [key] })));
      setOpen(false); setSelection(null); toast.success("Acessos atualizados");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return <>
    <Button variant="outline" size="sm" onClick={() => { setSelection(null); setOpen(true); }}><UsersRound className="mr-1.5 h-3.5 w-3.5" /> Contas</Button>
    <Dialog open={open} onOpenChange={(value) => { if (!save.isPending) setOpen(value); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Contas de {name}</DialogTitle></DialogHeader>
        {grants.isPending ? <p className="text-sm text-muted-foreground">Carregando…</p> : grants.isError ? <p className="text-sm text-destructive">Não foi possível carregar os acessos.</p> :
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {accounts.map((account) => <label key={account.id} className="flex items-center gap-3 border-b border-border py-3 text-sm">
              <Checkbox checked={chosen.includes(account.id)} disabled={save.isPending} onCheckedChange={(checked) => setSelection(checked ? [...chosen, account.id] : chosen.filter((id) => id !== account.id))} />
              <span className="min-w-0 truncate">@{account.username}</span>
            </label>)}
            {!accounts.length && <p className="text-sm text-muted-foreground">Nenhuma conta conectada.</p>}
          </div>}
        <DialogFooter><Button variant="ghost" disabled={save.isPending} onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={grants.isPending || grants.isError || save.isPending} onClick={() => save.mutate()}>Salvar acessos</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}