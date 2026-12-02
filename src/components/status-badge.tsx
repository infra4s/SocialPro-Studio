import { cn } from "@/lib/utils";
import { APPROVAL_LABEL, STATUS_LABEL } from "@/lib/format";

const STYLES: Record<string, string> = {
  draft: "bg-muted text-muted-foreground border-border",
  scheduled: "bg-primary/15 text-primary border-primary/30",
  processing: "bg-info/15 text-info border-info/30",
  published: "bg-success/15 text-success border-success/30",
  failed: "bg-destructive/15 text-destructive border-destructive/30",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        STYLES[status] ?? STYLES["draft"],
        className,
      )}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function ConnectionBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    connected: { label: "Conectada", cls: "bg-success/15 text-success border-success/30" },
    expired: { label: "Token expirado", cls: "bg-warning/15 text-warning border-warning/30" },
    error: { label: "Erro", cls: "bg-destructive/15 text-destructive border-destructive/30" },
    disconnected: { label: "Desconectada", cls: "bg-muted text-muted-foreground border-border" },
  };
  const item = map[status] ?? map["disconnected"]!;
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium", item.cls)}>
      {item.label}
    </span>
  );
}

export function ApprovalBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    not_required: "bg-muted text-muted-foreground border-border",
    pending: "bg-warning/15 text-warning border-warning/30",
    approved: "bg-success/15 text-success border-success/30",
    changes_requested: "bg-destructive/15 text-destructive border-destructive/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        map[status] ?? map["not_required"],
      )}
    >
      {APPROVAL_LABEL[status] ?? status}
    </span>
  );
}
