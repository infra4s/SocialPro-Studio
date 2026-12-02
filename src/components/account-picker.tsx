import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type PickerAccount = {
  id: string;
  username: string;
  name: string | null;
  profile_picture: string | null;
  connection_status: string;
  clients?: { name: string } | null;
  auth_provider?: string | null;
};

/** Rótulo do tipo de login: a mesma conta pode estar conectada pelos dois. */
export const providerLabel = (p?: string | null) => (p === "facebook" ? "via Facebook" : "via Instagram");

export function AccountAvatar({ a, size = 8 }: { a: Pick<PickerAccount, "username" | "profile_picture">; size?: number }) {
  const cls = size === 5 ? "h-5 w-5 text-[9px]" : size === 11 ? "h-11 w-11 text-sm" : "h-8 w-8 text-[11px]";
  return a.profile_picture ? (
    <img src={a.profile_picture} alt="" className={cn("shrink-0 rounded-full object-cover", cls)} />
  ) : (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-secondary font-semibold uppercase", cls)}>
      {a.username.slice(0, 2)}
    </span>
  );
}

export function AccountPicker({
  accounts,
  value,
  onChange,
}: {
  accounts: PickerAccount[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = accounts.find((a) => a.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="h-auto w-full justify-between py-2 font-normal">
          {selected ? (
            <span className="flex min-w-0 items-center gap-2 text-left">
              <AccountAvatar a={selected} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">@{selected.username}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {selected.clients?.name ?? "Sem cliente"} · {providerLabel(selected.auth_provider)}
                </span>
              </span>
            </span>
          ) : (
            <span className="text-muted-foreground">Buscar conta...</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command>
          <CommandInput placeholder="Buscar por @usuário, nome ou cliente..." />
          <CommandList>
            <CommandEmpty>Nenhuma conta encontrada.</CommandEmpty>
            <CommandGroup>
              {accounts.map((a) => (
                <CommandItem
                  key={a.id}
                  value={`${a.username} ${a.name ?? ""} ${a.clients?.name ?? ""} ${providerLabel(a.auth_provider)} ${a.id}`}
                  disabled={a.connection_status !== "connected"}
                  onSelect={() => {
                    onChange(a.id);
                    setOpen(false);
                  }}
                >
                  <AccountAvatar a={a} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">@{a.username}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {a.clients?.name ?? "Sem cliente"} · {providerLabel(a.auth_provider)}
                      {a.connection_status !== "connected" && " · desconectada"}
                    </span>
                  </span>
                  <Check className={cn("h-4 w-4", value === a.id ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
