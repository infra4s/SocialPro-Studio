import { Link, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getInvitation } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";


function InvitePage() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => getInvitation({ token }), retry: false });
  const [sessionEmail, setSessionEmail] = useState<string | null | undefined>(undefined);
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setSessionEmail(data.user?.email ?? null));
  }, []);

  async function accept() {
    setBusy(true);
    const { data, error } = await supabase.rpc("accept_invitation", { _token: token });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries();
    setJoined((data as string) ?? "organização");
  }

  // Signed in with the invited e-mail: accept automatically.
  useEffect(() => {
    const inv = invite.data;
    if (inv?.ok && sessionEmail && sessionEmail.toLowerCase() === inv.email.toLowerCase() && !joined && !busy) void accept();
  }, [invite.data, sessionEmail]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!invite.data?.ok) return;
    const email = invite.data.email;
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { data: { name }, emailRedirectTo: `${window.location.origin}/convite/${token}` },
        });
        if (error) throw error;
        if (!data.session) {
          toast.success("Conta criada! Confirme seu e-mail pelo link que enviamos para concluir o convite.", { duration: 10000 });
          setMode("login");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      setSessionEmail(email);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const inv = invite.data;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="panel w-full max-w-sm space-y-4 p-6">
        {invite.isLoading || sessionEmail === undefined ? (
          <p className="text-sm text-muted-foreground">Carregando convite...</p>
        ) : !inv?.ok ? (
          <p className="text-sm">{inv?.reason ?? "Convite inválido."}</p>
        ) : joined ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
            <h1 className="text-lg font-semibold">Convite aceito!</h1>
            <p className="text-sm text-muted-foreground">Você agora faz parte da organização <strong className="text-foreground">{joined}</strong> como {inv.role}.</p>
            <Button asChild className="w-full"><Link to="/dashboard">Ir para o painel</Link></Button>
          </div>
        ) : sessionEmail && sessionEmail.toLowerCase() !== inv.email.toLowerCase() ? (
          <div className="space-y-3">
            <p className="text-sm">Este convite foi enviado para <strong>{inv.email}</strong>, mas você está conectado como {sessionEmail}.</p>
            <Button variant="outline" className="w-full" onClick={async () => { await supabase.auth.signOut(); setSessionEmail(null); }}>Sair e usar o e-mail convidado</Button>
          </div>
        ) : sessionEmail ? (
          <p className="text-sm text-muted-foreground">Aceitando convite...</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <h1 className="text-lg font-semibold">Convite para {inv.organization}</h1>
              <p className="text-sm text-muted-foreground">Função: {inv.role}. {mode === "signup" ? "Crie sua conta para aceitar." : "Entre para aceitar."}</p>
            </div>
            {mode === "signup" && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Nome</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" value={inv.email} readOnly disabled />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Senha</Label>
              <Input id="password" type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <Button type="submit" className="w-full" disabled={busy}>{mode === "signup" ? "Criar conta e aceitar" : "Entrar e aceitar"}</Button>
            <button type="button" className="w-full text-xs text-muted-foreground hover:text-foreground" onClick={() => setMode(mode === "signup" ? "login" : "signup")}>
              {mode === "signup" ? "Já tenho conta" : "Criar conta"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default InvitePage;
