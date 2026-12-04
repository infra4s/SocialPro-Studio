import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  BarChart3,
  Building2,
  CalendarDays,
  Images,
  LayoutDashboard,
  LogOut,
  Menu,
  Send,
  Settings,
  Users,
  Instagram,
  ScrollText,
} from "lucide-react";
import { useApproval, APPROVAL_MESSAGE } from "@/hooks/use-approval";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NotificationsBell } from "@/components/notifications-bell";
import { CreateOrganizationModal } from "@/components/create-organization-modal";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/calendario", label: "Calendário", icon: CalendarDays },
  { to: "/publicacoes", label: "Publicações", icon: Send },
  { to: "/biblioteca", label: "Biblioteca", icon: Images },
  { to: "/clientes", label: "Clientes", icon: Building2 },
  { to: "/contas", label: "Contas", icon: Instagram },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/equipe", label: "Equipe", icon: Users },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
] as const;

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useLocation().pathname;
  const { data: ws } = useWorkspace();
  const items = NAV.filter((i) => i.to !== "/equipe" || ws?.role === "admin" || ws?.role === "editor");
  return (
    <nav className="flex min-h-0 flex-col gap-1 overflow-y-auto px-3">
      {[...items, ...(ws?.role === "admin" ? [{ to: "/logs", label: "Histórico", icon: ScrollText } as const] : [])].map((item) => {
        const active = pathname.startsWith(item.to);
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
            )}
          >
            <item.icon className={cn("h-4 w-4", active && "text-primary")} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

const APP_VERSION = "v1.17.6";

/** Rodapé do menu lateral: versão, perfil (leva à aba Perfil das Configurações) e Sair como último item. */
function SidebarFooter({ signOut, onNavigate }: { signOut: () => void; onNavigate?: () => void }) {
  const { data: ws } = useWorkspace();
  return (
    <div className="mt-auto space-y-2 border-t border-sidebar-border p-3">
      <p className="px-3 text-[11px] font-medium tracking-wide text-muted-foreground">{APP_VERSION}</p>
      <Link
        to="/configuracoes?tab=profile"
        onClick={onNavigate}
        title="Abrir meu perfil"
        className="flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-sidebar-accent/60"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold uppercase">
          {(ws?.name ?? "?").slice(0, 2)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium">{ws?.name}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{ws?.email}</span>
        </span>
      </Link>
      <Button variant="destructive" className="w-full" onClick={signOut}>
        <LogOut className="mr-2 h-4 w-4" /> Sair
      </Button>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2 px-6 py-5">
      <img src="/logo.png" alt="" className="h-8 w-8 shrink-0" />
      <div className="leading-tight">
        <p className="text-sm font-semibold">4Scale Social</p>
        <p className="text-[11px] text-muted-foreground">Gestão de Instagram</p>
      </div>
    </div>
  );
}

export function AppShell(props: { title: string; actions?: ReactNode; children: ReactNode }) {
  const { data: approval, isLoading } = useApproval();
  const { data: ws, isLoading: wsLoading } = useWorkspace();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate("/auth", { replace: true });
  }

  if (isLoading || wsLoading) return <div className="min-h-screen bg-background" />;
  if (ws === null) return <CreateOrganizationModal onSignOut={signOut} />;
  if (!approval || approval.status !== "approved" || approval.suspended) {
    const msg =
      approval?.suspended && approval.status === "approved"
        ? APPROVAL_MESSAGE.suspended
        : approval?.status === "rejected"
          ? APPROVAL_MESSAGE.rejected
          : APPROVAL_MESSAGE.pending;
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="panel max-w-sm space-y-4 p-6 text-center">
          <p className="font-semibold">{msg}</p>
          {approval?.status === "pending" && (
            <p className="text-sm text-muted-foreground">Você receberá acesso assim que sua conta for aprovada.</p>
          )}
          <Button variant="outline" onClick={signOut}>
            Sair
          </Button>
        </div>
      </div>
    );
  }
  return <Shell {...props} signOut={signOut} />;
}

function Shell({
  title,
  actions,
  children,
  signOut,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  signOut: () => void;
}) {
  const { data: ws } = useWorkspace();
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <Brand />
        <NavList />
        <SidebarFooter signOut={signOut} />
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur lg:px-8">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex flex-col gap-0 bg-sidebar p-0 w-64">
              <Brand />
              <NavList onNavigate={() => setOpen(false)} />
              <SidebarFooter signOut={signOut} onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="truncate text-xs text-muted-foreground">{ws?.workspaceName ?? "Carregando..."}</p>
          </div>

          <div className="flex items-center gap-2">
            {actions}
            <NotificationsBell />
          </div>
        </header>

        <main className="px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
