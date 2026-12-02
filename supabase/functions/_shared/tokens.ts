// Tokens de link aleatórios: só o hash SHA-256 (hex) é gravado no banco.
export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const isTokenShape = (t: string) => /^[a-f0-9]{64}$/.test(t);

export const ROLE_LABEL: Record<string, string> = { admin: "Administrador", editor: "Gestor", viewer: "Social Media" };

/** Origem pública do app (links de convite/aprovação e retorno do OAuth). */
export function appUrl(): string {
  const v = Deno.env.get("APP_URL") ?? "https://socialpro.4scale.com.br";
  try {
    return new URL(v).origin;
  } catch {
    return "https://socialpro.4scale.com.br";
  }
}
