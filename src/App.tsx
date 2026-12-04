import { useEffect, useState, type ReactNode } from "react";
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { safeReturnPath, writePendingNonce } from "@/lib/meta-return";
import { ErrorBoundary } from "@/components/error-boundary";

import AuthPage from "@/pages/auth";
import ResetPassword from "@/pages/reset-password";
import InvitePage from "@/pages/convite";
import ExternalApprovalPage from "@/pages/aprovacao-externa";
import PrivacyPage from "@/pages/privacidade";
import TermsPage from "@/pages/termos";
import DataDeletionPage from "@/pages/exclusao-de-dados";
import Dashboard from "@/pages/dashboard";
import CalendarPage from "@/pages/calendario";
import PostsPage from "@/pages/publicacoes";
import LibraryPage from "@/pages/biblioteca";
import AccountsPage from "@/pages/contas";
import ClientsPage from "@/pages/clientes";
import AnalyticsPage from "@/pages/analytics";
import TeamPage from "@/pages/equipe";
import SettingsPage from "@/pages/configuracoes";
import ApprovalsPage from "@/pages/aprovacoes";
import HistoryPage from "@/pages/logs";

/** Define o título da aba (substitui o head() das rotas do TanStack). */
function Page({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return <>{children}</>;
}

type AuthState = "loading" | "in" | "out";

function useAuthState(): AuthState {
  const [state, setState] = useState<AuthState>("loading");
  useEffect(() => {
    supabase.auth.getUser().then(({ data, error }) => setState(!error && data.user ? "in" : "out"));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") setState("out");
      else if (session?.user) setState("in");
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  return state;
}

/** Guarda das rotas autenticadas (equivalente ao antigo layout /_authenticated). */
function RequireAuth() {
  const state = useAuthState();
  const location = useLocation();
  if (state === "loading") return <div className="min-h-screen bg-background" />;
  if (state === "out") {
    const href = location.pathname + location.search;
    // Retorno do Instagram com a sessão expirada: guarda o nonce para retomar após o login.
    const n = new URLSearchParams(location.search).get("n");
    if (location.pathname === "/contas" && n) writePendingNonce(n);
    const back = safeReturnPath(href);
    return <Navigate to={back ? `/auth?redirect=${encodeURIComponent(back)}` : "/auth"} replace />;
  }
  return <Outlet />;
}

function HomeRedirect() {
  const state = useAuthState();
  if (state === "loading") return <div className="min-h-screen bg-background" />;
  return <Navigate to={state === "in" ? "/dashboard" : "/auth"} replace />;
}

function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">A página que você procura não existe ou foi movida.</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

const T = (t: string) => `${t} — 4Scale Social`;

export default function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/auth" element={<Page title={T("Entrar")}><AuthPage /></Page>} />
          <Route path="/reset-password" element={<Page title={T("Redefinir senha")}><ResetPassword /></Page>} />
          <Route path="/convite/:token" element={<Page title={T("Convite para organização")}><InvitePage /></Page>} />
          <Route path="/aprovacao/:token" element={<Page title={T("Aprovação de publicações")}><ExternalApprovalPage /></Page>} />
          <Route path="/privacidade" element={<Page title={T("Política de Privacidade")}><PrivacyPage /></Page>} />
          <Route path="/termos" element={<Page title={T("Termos de Serviço")}><TermsPage /></Page>} />
          <Route path="/exclusao-de-dados" element={<Page title={T("Exclusão de Dados")}><DataDeletionPage /></Page>} />

          <Route element={<RequireAuth />}>
            <Route path="/dashboard" element={<Page title={T("Dashboard")}><Dashboard /></Page>} />
            <Route path="/calendario" element={<Page title={T("Calendário editorial")}><CalendarPage /></Page>} />
            <Route path="/publicacoes" element={<Page title={T("Publicações")}><PostsPage /></Page>} />
            <Route path="/biblioteca" element={<Page title={T("Biblioteca de mídia")}><LibraryPage /></Page>} />
            <Route path="/clientes" element={<Page title={T("Clientes")}><ClientsPage /></Page>} />
            <Route path="/analytics" element={<Page title={T("Analytics")}><AnalyticsPage /></Page>} />
            <Route path="/contas" element={<Page title={T("Contas do Instagram")}><AccountsPage /></Page>} />
            <Route path="/equipe" element={<Page title={T("Equipe")}><TeamPage /></Page>} />
            <Route path="/configuracoes" element={<Page title={T("Configurações")}><SettingsPage /></Page>} />
            <Route path="/aprovacoes" element={<Page title={T("Aprovação de usuários")}><ApprovalsPage /></Page>} />
            <Route path="/logs" element={<Page title={T("Histórico")}><HistoryPage /></Page>} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
