// Client-safe: retomada da conexão do Instagram após um login intermediário.
const COOKIE = "meta_pending";

export function readPendingNonce(): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|;\s*)meta_pending=([^;]+)/);
  return m ? decodeURIComponent(m[1]!) : null;
}

/** Guarda o nonce pendente (retorno do Instagram) para sobreviver a um login intermediário. Não contém tokens. */
export function writePendingNonce(nonce: string) {
  if (typeof document === "undefined") return;
  document.cookie = `${COOKIE}=${encodeURIComponent(nonce)}; Path=/; Max-Age=${30 * 60}; Secure; SameSite=Lax`;
}

export function clearPendingNonce() {
  if (typeof document === "undefined") return;
  document.cookie = `${COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
}

/** Retorno pós-login: somente caminhos internos permitidos, com query (evita open redirect). */
const RETURN_ALLOW = ["/contas", "/dashboard"];
export function safeReturnPath(p: string | null | undefined) {
  if (!p || !p.startsWith("/") || p.startsWith("//") || p.includes("\\")) return null;
  const path = p.split(/[?#]/)[0];
  return RETURN_ALLOW.includes(path!) ? p : null;
}

/** Destino após login: caminho preservado; senão retoma a conexão pendente (cookie); senão o painel. */
export function postLoginPath(redirect?: string | null): string {
  const back = safeReturnPath(redirect);
  if (back) return back;
  const n = readPendingNonce();
  return n ? `/contas?meta=select&n=${encodeURIComponent(n)}` : "/dashboard";
}
