import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function CreateOrganizationModal({ onSignOut }: { onSignOut: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.rpc("create_organization", { _name: name });
    setLoading(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Organização criada! Você é o administrador.");
    await qc.invalidateQueries();
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 px-4 backdrop-blur-md">
        <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="create-org-title" className="panel w-full max-w-md space-y-5 p-6 shadow-2xl">
          <div className="space-y-1">
            <h2 id="create-org-title" className="text-lg font-semibold">Criar Organização</h2>
            <p className="text-sm text-muted-foreground">Dê um nome à sua organização. Você será o administrador e poderá convidar a equipe.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-name">Nome da Organização</Label>
            <Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoFocus />
          </div>
          <Button type="submit" className="w-full" disabled={loading || name.trim().length < 2}>
            Criar Organização
          </Button>
          <button type="button" onClick={onSignOut} className="w-full text-xs text-muted-foreground hover:text-foreground">
            Sair
          </button>
        </form>
      </div>
    </div>
  );
}
