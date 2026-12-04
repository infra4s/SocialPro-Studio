import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { TIMEZONES } from "@/lib/format";
import { NotificationPreferences } from "@/components/notification-preferences";


function SettingsPage() {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [timezone, setTimezone] = useState("America/Sao_Paulo");
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  // A aba fica na URL (?tab=profile): o perfil do menu lateral abre direto na aba Perfil.
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") ?? "profile";

  useEffect(() => {
    if (!ws) return;
    setName(ws.name);
    setWorkspaceName(ws.workspaceName);
    setTimezone(ws.timezone);
  }, [ws]);

  async function saveProfile() {
    if (!ws) return;
    const { error } = await supabase.from("profiles").update({ name }).eq("id", ws.userId);
    if (error) { toast.error(error.message); return; }
    await supabase.auth.updateUser({ data: { name } });
    queryClient.invalidateQueries({ queryKey: ["workspace"] });
    toast.success("Perfil atualizado");
  }

  async function saveWorkspace() {
    if (!ws) return;
    const { error } = await supabase
      .from("workspaces")
      .update({ name: workspaceName, timezone })
      .eq("id", ws.workspaceId);
    if (error) { toast.error(error.message); return; }
    queryClient.invalidateQueries({ queryKey: ["workspace"] });
    toast.success("Workspace atualizado");
  }

  async function changePassword() {
    const { error } = await supabase.auth.updateUser({ password, current_password: currentPassword } as never);
    if (error) { toast.error(error.message); return; }
    setPassword("");
    setCurrentPassword("");
    toast.success("Senha alterada");
  }

  return (
    <AppShell title="Configurações">
      <Tabs value={tab} onValueChange={(v) => setSearchParams({ tab: v }, { replace: true })} className="max-w-2xl">
        <TabsList>
          <TabsTrigger value="profile">Perfil</TabsTrigger>
          <TabsTrigger value="workspace">Workspace</TabsTrigger>
          <TabsTrigger value="notifications">Notificações</TabsTrigger>
          <TabsTrigger value="integrations">Integrações</TabsTrigger>
          <TabsTrigger value="security">Segurança</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="panel mt-4 space-y-4 p-5">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>E-mail</Label>
            <Input value={ws?.email ?? ""} disabled />
          </div>
          <Button onClick={saveProfile}>Salvar perfil</Button>
        </TabsContent>

        <TabsContent value="workspace" className="panel mt-4 space-y-4 p-5">
          <div className="space-y-1.5">
            <Label>Nome da agência / workspace</Label>
            <Input value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Fuso horário padrão</Label>
            <Select value={timezone} onValueChange={setTimezone}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map((tz) => (
                  <SelectItem key={tz} value={tz}>
                    {tz}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={saveWorkspace}>Salvar workspace</Button>
        </TabsContent>

        <TabsContent value="notifications" className="panel mt-4 p-5">
          <NotificationPreferences />
        </TabsContent>

        <TabsContent value="integrations" className="panel mt-4 space-y-3 p-5 text-sm">
          <p className="font-medium">Instagram Login (API do Instagram)</p>
          <p className="text-muted-foreground">
            Para conectar contas e publicar automaticamente, o backend precisa de:
          </p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>INSTAGRAM_APP_ID (tela "API setup with Instagram login")</li>
            <li>INSTAGRAM_APP_SECRET</li>
            <li>META_REDIRECT_URI (endpoint /api/public/meta/callback)</li>
          </ul>
          <p className="text-muted-foreground">
            META_APP_ID e META_APP_SECRET são usados apenas por contas antigas conectadas pelo login do Facebook.
          </p>
          <p className="text-muted-foreground">
            Os tokens ficam armazenados apenas no backend e nunca são expostos no navegador.
          </p>
        </TabsContent>

        <TabsContent value="security" className="panel mt-4 space-y-4 p-5">
          <div className="space-y-1.5">
            <Label>Senha atual</Label>
            <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Nova senha</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} />
          </div>
          <Button onClick={changePassword} disabled={password.length < 6}>
            Alterar senha
          </Button>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}

export default SettingsPage;
