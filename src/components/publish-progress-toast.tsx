import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

export const PUBLISH_TOAST_ID = "publish-progress";

const STEPS = ["Conectando...", "Publicando...", "Atualizando..."];

export function PublishProgressToast() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setStep((s) => (s + 1) % STEPS.length), 1600);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-popover px-4 py-3 shadow-soft">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
      <span key={step} className="publish-toast-step text-sm font-medium text-foreground">
        {STEPS[step]}
      </span>
    </div>
  );
}
