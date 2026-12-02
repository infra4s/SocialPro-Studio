export const POST_TYPE_LABEL: Record<string, string> = {
  post: "Post",
  carousel: "Carrossel",
  reel: "Reel",
  story: "Story",
};

export const STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  scheduled: "Agendado",
  processing: "Processando",
  published: "Publicado",
  failed: "Falhou",
};

export const ROLE_LABEL: Record<string, string> = {
  admin: "Administrador",
  editor: "Gestor",
  viewer: "Social Media",
};

export function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("pt-BR");
}

export function formatTime(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return `${formatDate(value)} às ${formatTime(value)}`;
}

export const TIMEZONES = [
  "America/Sao_Paulo",
  "America/Manaus",
  "America/Recife",
  "America/New_York",
  "Europe/Lisbon",
  "Europe/London",
  "UTC",
];

export const APPROVAL_LABEL: Record<string, string> = {
  not_required: "Sem aprovação",
  pending: "Aguardando aprovação",
  approved: "Aprovada",
  changes_requested: "Alterações solicitadas",
};
