import assert from "node:assert/strict";
import { test } from "node:test";

import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import { matchPages } from "@/components/quick-switcher";
import { Shell } from "@/components/shell";
import { LocaleProvider } from "@/lib/i18n";

test("the quick switcher matches names without accents, case or outer spaces", () => {
  const pages = [{ name: "Configurações" }, { name: "Chat" }, { name: "Abläufe" }];
  const names = (query: string) => matchPages(pages, query).map((page) => page.name);
  assert.deepEqual(names("configuracoes"), ["Configurações"]);
  assert.deepEqual(names("CHAT"), ["Chat"]);
  assert.deepEqual(names("  ablauf "), ["Abläufe"]);
  assert.deepEqual(names(""), ["Configurações", "Chat", "Abläufe"]);
  assert.deepEqual(names("   "), ["Configurações", "Chat", "Abläufe"]);
  assert.deepEqual(names("billing"), []);
});

test("the sidebar shows a named hint button, which says Control on the server", () => {
  for (const [locale, name] of [["en", "Go to page"], ["de", "Zu einer Seite springen"]] as const) {
    const html = renderToStaticMarkup(
      <AppRouterContext.Provider value={{} as AppRouterInstance}>
        <LocaleProvider initialLocale={locale}>
          <Shell>
            <p>page</p>
          </Shell>
        </LocaleProvider>
      </AppRouterContext.Provider>,
    );
    const button = html.match(/<button\b[^>]*aria-keyshortcuts="[^"]*"[^>]*>.*?<\/button>/)?.[0] ?? "";
    assert.match(button, /aria-keyshortcuts="Control\+K"/);
    assert.ok(button.includes(`aria-label="${name}"`), button);
    assert.match(button, /<kbd[^>]*>Ctrl\+K<\/kbd>/);
  }
});
