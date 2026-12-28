"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Lock, Search } from "lucide-react";
import { cn } from "cn";

import { RAIL_BLOCK } from "@/components/sidebar-rail";
import { useSkillsWorkspace } from "@/components/skills-workspace";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { useApple } from "@/hooks/use-apple";
import { trackProductEvent } from "@/lib/analytics/product-client";
import { useLocale } from "@/lib/i18n";
import { isComposing, isShortcut, shortcutLabel } from "@/lib/shortcuts";

export type SwitcherPage = { key: string; name: string; href: string; locked: boolean; icon: React.ComponentType<{ className?: string }> };

/** Letters without accents, so that "configuracoes" finds "Configurações". */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function matchPages<T extends { name: string }>(pages: T[], query: string) {
  return pages.filter((page) => plain(page.name).includes(plain(query.trim())));
}

/** Command/Control+K on every workbench page, and its button in the narrow sidebar. */
export function QuickSwitcher({ pages, orgId }: { pages: SwitcherPage[]; orgId: string | null }) {
  const { t } = useLocale();
  const { isMobile } = useSidebar();
  const apple = useApple();
  const [open, setOpen] = React.useState(false);

  const show = (method: "keyboard" | "pointer") => {
    setOpen(true);
    trackProductEvent("waka_quick_switcher", { org_id: orgId, action: "opened", method });
  };
  const onKey = React.useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || !isShortcut(event, "k", apple)) return;
    // Also with a dialog open: the browser would move to its address bar.
    event.preventDefault();
    if (!document.querySelector("[role=dialog], [role=alertdialog]")) show("keyboard");
  });
  React.useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  return (
    <>
      {isMobile ? null : (
        <button
          type="button"
          aria-label={t("quickSwitcher")}
          aria-keyshortcuts={apple ? "Meta+K" : "Control+K"}
          onClick={(event) => show(event.detail ? "pointer" : "keyboard")}
          className={cn(RAIL_BLOCK, "min-h-12.5 gap-1 pt-2 pb-1 text-muted-foreground hover:bg-accent hover:text-foreground")}
        >
          <Search aria-hidden className="size-[18px] shrink-0 stroke-[1.7]" />
          <kbd className="font-sans">{shortcutLabel("K", apple)}</kbd>
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="top-[15vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogTitle className="sr-only">{t("quickSwitcher")}</DialogTitle>
          <PageList pages={pages} orgId={orgId} onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function PageList({ pages, orgId, onClose }: { pages: SwitcherPage[]; orgId: string | null; onClose(): void }) {
  const { t } = useLocale();
  const router = useRouter();
  const { confirmLeave } = useSkillsWorkspace();
  const id = React.useId();
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState(0);
  const matches = matchPages(pages, query);

  const go = (page: SwitcherPage, method: "keyboard" | "pointer") => {
    trackProductEvent("waka_quick_switcher", { org_id: orgId, action: "selected", method, destination: page.key });
    onClose();
    confirmLeave(() => router.push(page.href));
  };

  return (
    <>
      <input
        role="combobox"
        aria-expanded
        aria-autocomplete="list"
        aria-controls={id}
        aria-activedescendant={matches[selected] ? `${id}-${selected}` : undefined}
        aria-label={t("quickSwitcher")}
        placeholder={t("quickSwitcher")}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setSelected(0);
        }}
        onKeyDown={(event) => {
          if (isComposing(event.nativeEvent)) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!matches.length) return;
            const next = (selected + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length;
            setSelected(next);
            document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
          } else if (event.key === "Enter") {
            event.preventDefault();
            if (matches[selected]) go(matches[selected], "keyboard");
          }
        }}
        className="h-12 w-full border-b border-border bg-transparent px-4 text-md outline-none placeholder:text-subtle-foreground sm:text-sm"
      />
      <ul id={id} role="listbox" aria-label={t("quickSwitcher")} className="max-h-[70svh] overflow-y-auto p-2 empty:hidden">
        {matches.map((page, index) => (
          <li
            key={page.key}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === selected}
            onMouseMove={() => setSelected(index)}
            // Keep the focus in the box.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => go(page, "pointer")}
            className={cn("flex h-10 cursor-pointer items-center gap-3 rounded-md px-3", index === selected && "bg-accent")}
          >
            <page.icon className="size-4 shrink-0 text-muted-foreground" />
            {page.name}
            {page.locked ? <Lock role="img" aria-label={t("navLocked")} className="ml-auto size-3.5 text-subtle-foreground" /> : null}
          </li>
        ))}
      </ul>
      <p role="status" className="px-4 py-6 text-center text-muted-foreground empty:hidden">{matches.length ? null : t("quickSwitcherEmpty")}</p>
    </>
  );
}
