// Keyboard shortcuts (openwaka/openwaka#7): the same checks as a macOS, Windows and Linux browser, then analytics,
// unsaved edits, a phone, Chinese and the dark theme. The operating system is emulated: navigator.platform and the user agent.
import { visitorPage } from "../analytics-page.mjs";
import { zipFiles } from "../fake-github.mjs";
import { test } from "../harness.mjs";

const chrome = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SYSTEMS = {
  macOS: { platform: "MacIntel", userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${chrome}`, apple: true },
  Windows: { platform: "Win32", userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome}` },
  Linux: { platform: "Linux x86_64", userAgent: `Mozilla/5.0 (X11; Linux x86_64) ${chrome}` },
};

const sse = [{ type: "start" }, { type: "finish" }].map((part) => `data: ${JSON.stringify(part)}\n\n`).join("") + "data: [DONE]\n\n";

/** A signed-in page of one system. What the composer sends is recorded and answered here, so no model is needed. */
async function open(t, user, system, { path = "/chat", ...options } = {}) {
  const page = await visitorPage(t, user, { userAgent: system.userAgent, viewport: { width: 1280, height: 800 }, ...options });
  await page.addInitScript((platform) => Object.defineProperty(navigator, "platform", { get: () => platform }), system.platform);
  page.sent = [];
  await page.route("**/eve/v1/web", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    page.sent.push(route.request().postDataJSON().messages.at(-1).parts.find((part) => part.type === "text").text);
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" }, body: sse });
  });
  await page.goto(path, { timeout: 120_000 });
  return page;
}

/** The chat is hydrated once it has asked for its introduction, which only an effect does. */
async function chatReady(t, page) {
  await t.waitFor(() => page.sent.length === 1, { timeout: 120_000, message: "the introduction request" });
}

const focused = (locator) => locator.evaluate((element) => element === document.activeElement);
const settle = (page) => page.waitForTimeout(600);
const keydown = (locator, init) => locator.evaluate((element, init) => {
  element.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
}, init);

async function shortcuts(t, name) {
  const system = SYSTEMS[name];
  const mod = system.apple ? "Meta" : "Control";
  const other = system.apple ? "Control" : "Meta";
  const hint = system.apple ? "⌘K" : "Ctrl+K";
  const slug = name.toLowerCase();

  const user = await t.user(`${name} Admin`);
  await t.team(user, `${name} Team`);
  const page = await open(t, user, system);
  await chatReady(t, page);

  const button = page.getByRole("button", { name: "Go to page" });
  const dialog = page.getByRole("dialog", { name: "Go to page" });
  const search = page.getByRole("combobox", { name: "Go to page" });
  const options = dialog.getByRole("option");
  const active = dialog.locator("[role=option][aria-selected=true]");
  const composer = page.getByRole("textbox", { name: "Message Waka" });
  const sidebar = page.locator("[data-slot=sidebar][data-state]").first();
  const pathname = () => new URL(page.url()).pathname;
  const openSwitcher = async () => {
    await page.keyboard.press(`${mod}+k`);
    await search.waitFor();
    await t.waitFor(() => focused(search), { timeout: 5_000, message: "the switcher input to have the focus" });
  };
  const closed = () => dialog.waitFor({ state: "hidden" });

  // 1. The button, the shortcut and the list.
  await t.waitFor(async () => (await button.innerText()).trim() === hint, { message: `the button to show ${hint}` });
  t.assert.equal(await button.getAttribute("aria-keyshortcuts"), `${mod}+K`);
  await t.screenshot(page, `${slug}-hint`, { fullPage: false, caption: `${name}: the button in the narrow sidebar shows ${hint}.` });

  await composer.focus();
  await page.keyboard.press(`${other}+k`);
  await settle(page);
  t.assert.equal(await dialog.count(), 0, `${other}+K does not open the switcher`);
  await openSwitcher();
  t.assert.equal((await active.innerText()).trim(), "Chat");
  await t.screenshot(page, `${slug}-switcher`, { fullPage: false, caption: `${name}: ${hint} opens the switcher with its input focused.` });

  const names = (await options.allInnerTexts()).map((text) => text.trim());
  await page.keyboard.press("ArrowDown");
  t.assert.equal((await active.innerText()).trim(), names[1]);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  t.assert.equal((await active.innerText()).trim(), names.at(-1), "ArrowUp on the first entry goes to the last");
  await page.keyboard.press("ArrowDown");
  t.assert.equal((await active.innerText()).trim(), names[0]);

  await search.fill("zzzz");
  await dialog.getByText("No matching page").waitFor();
  t.assert.equal(await options.count(), 0);
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  t.assert.equal(pathname(), "/chat");
  await search.fill("s");
  t.assert.ok((await options.count()) > 1);
  await t.screenshot(page, `${slug}-filtered`, { fullPage: false, caption: `${name}: the list filtered by “s”.` });
  await page.keyboard.press("Escape");
  await closed();
  // Focus failures are collected and asserted at the end, so that the other checks still run.
  const lost = [];
  const returns = async (locator, where) => {
    await t.waitFor(() => focused(locator), { timeout: 5_000 }).catch(async () => {
      lost.push(`after Escape the focus is on <${await page.evaluate(() => document.activeElement.tagName.toLowerCase())}>, not back on the ${where}`);
    });
  };
  await returns(composer, "composer");

  await button.click();
  await search.waitFor();
  await page.keyboard.press("Escape");
  await closed();
  await returns(button, "button");

  for (const [query, label, path] of [["autom", "Automations", "/reminders"], ["skil", "Skills", "/skills"], ["integr", "Integrations", "/connector"], ["memb", "Members", "/members"], ["chat", "Chat", "/chat"]]) {
    await openSwitcher();
    await page.keyboard.type(query);
    t.assert.equal((await active.innerText()).trim(), label);
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname.startsWith(path), { timeout: 90_000 });
    await closed();
  }
  await openSwitcher();
  await options.filter({ hasText: /^Skills$/ }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/skills"), { timeout: 90_000 });
  await closed();

  // 5. Nothing happens while another dialog is open. (The Skills page has one.)
  await page.getByRole("button", { name: "Upload skill", exact: true }).first().click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press(`${mod}+k`);
  await settle(page);
  t.assert.equal(await search.count(), 0, "no switcher over another dialog");
  t.assert.equal(await page.getByRole("dialog").count(), 1);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });

  // 2. The composer.
  page.sent.length = 0;
  await page.goto("/chat");
  await composer.waitFor();
  // A new load of the still empty history asks for the introduction again.
  await chatReady(t, page);
  const send = page.getByRole("button", { name: "Send" });
  t.assert.equal(await send.getAttribute("title"), `Send · ${system.apple ? "⌘Enter" : "Ctrl+Enter"}`);
  t.assert.equal(await send.getAttribute("aria-keyshortcuts"), `${mod}+Enter`);
  const sends = async (text) => {
    const before = page.sent.length;
    await page.keyboard.press(`${mod}+Enter`);
    await t.waitFor(() => page.sent.length === before + 1, { timeout: 30_000, message: `“${text}” to be sent` });
    t.assert.equal(page.sent.at(-1), text);
    await t.waitFor(async () => (await composer.inputValue()) === "", { timeout: 10_000, message: "an empty composer" });
  };
  await composer.fill("first line");
  await composer.press("Shift+Enter");
  await page.keyboard.type("second line");
  t.assert.equal(await composer.inputValue(), "first line\nsecond line");
  t.assert.equal(page.sent.length, 1, "Shift+Enter sends nothing");
  await sends("first line\nsecond line");

  for (const [draft, menuName] of [["/a", "Skills"], ["hello !", "Reply model"]]) {
    const menu = page.getByRole("listbox", { name: menuName });
    await composer.fill("");
    await composer.pressSequentially(draft);
    await menu.waitFor();
    // The skills menu highlights nothing until an arrow key; the model menu takes its first entry without one.
    if (menuName === "Skills") await composer.press("ArrowDown");
    const before = page.sent.length;
    await composer.press("Enter");
    await menu.waitFor({ state: "hidden" });
    const picked = await composer.inputValue();
    t.assert.ok(picked !== draft && picked.startsWith(draft), `plain Enter picks from ${menuName}: ${picked}`);
    t.assert.equal(page.sent.length, before, "plain Enter with a menu open sends nothing");
    await composer.fill("");
    await composer.pressSequentially(draft);
    await menu.waitFor();
    if (menuName === "Skills") await composer.press("ArrowDown");
    await sends(draft);
  }

  // 3. The sidebar.
  const state = () => sidebar.getAttribute("data-state");
  t.assert.equal(await state(), "expanded");
  await page.keyboard.press(`${other}+b`);
  await settle(page);
  t.assert.equal(await state(), "expanded", `${other}+B does not toggle the sidebar`);
  await page.keyboard.press(`${mod}+b`);
  await t.waitFor(async () => (await state()) === "collapsed", { timeout: 5_000, message: "a hidden sidebar" });
  await settle(page);
  await t.screenshot(page, `${slug}-sidebar-hidden`, { fullPage: false, caption: `${name}: ${mod === "Meta" ? "⌘B" : "Ctrl+B"} hides the sidebar.` });
  await page.keyboard.press(`${mod}+b`);
  await t.waitFor(async () => (await state()) === "expanded", { timeout: 5_000, message: "the sidebar again" });

  // 4. Keys that belong to an input method. Each plain synthetic key afterwards proves that the event reaches the handler.
  const meta = system.apple ? { metaKey: true } : { ctrlKey: true };
  const k = { key: "k", code: "KeyK", ...meta };
  const b = { key: "b", code: "KeyB", ...meta };
  const enter = { key: "Enter", code: "Enter" };
  const ime = [{ isComposing: true }, { keyCode: 229 }];
  await composer.fill("にほん");
  await composer.focus();
  const sentBefore = page.sent.length;
  for (const flag of ime) {
    for (const event of [k, b, enter, { ...enter, ...meta }]) await keydown(composer, { ...event, ...flag });
  }
  await settle(page);
  t.assert.equal(await dialog.count(), 0);
  t.assert.equal(await state(), "expanded");
  t.assert.equal(page.sent.length, sentBefore);
  t.assert.equal(await composer.inputValue(), "にほん");
  await keydown(composer, b);
  await t.waitFor(async () => (await state()) === "collapsed", { timeout: 5_000, message: "the plain synthetic B to toggle" });
  await keydown(composer, b);
  await keydown(composer, enter);
  await t.waitFor(() => page.sent.length === sentBefore + 1, { timeout: 30_000, message: "the plain synthetic Enter to send" });
  await keydown(composer, k);
  await search.waitFor();
  await search.fill("skil");
  for (const flag of ime) {
    for (const event of [k, b, enter, { ...enter, ...meta }, { key: "ArrowDown", code: "ArrowDown" }]) await keydown(search, { ...event, ...flag });
  }
  await settle(page);
  t.assert.equal(await dialog.count(), 1);
  t.assert.equal(await state(), "expanded");
  t.assert.equal(pathname(), "/chat");
  t.assert.equal((await active.innerText()).trim(), "Skills");
  await keydown(search, enter);
  await page.waitForURL((url) => url.pathname.startsWith("/skills"), { timeout: 90_000 });

  t.assert.deepEqual(page.errors, []);
  t.assert.deepEqual(lost, []);
}

for (const name of Object.keys(SYSTEMS)) {
  test(`keyboard shortcuts on ${name}`, (t) => shortcuts(t, name), { timeout: 420_000 });
}

test("quick switcher: analytics, unsaved edits, a phone, Chinese and the dark theme", async (t) => {
  const user = await t.user("Switcher Admin");
  const team = await t.team(user, "Switcher Team");
  const page = await open(t, user, SYSTEMS.Linux);
  await chatReady(t, page);
  const search = page.getByRole("combobox", { name: "Go to page" });
  const events = () => t.posthog.events.filter((e) => e.event === "waka_quick_switcher" && e.properties.org_id === team.id);

  const typed = "integrzq-secret";
  await page.keyboard.press("Control+k");
  await search.fill(typed);
  await search.fill("integr");
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => url.pathname.startsWith("/connector"), { timeout: 90_000 });
  await page.getByRole("button", { name: "Go to page" }).click();
  await page.getByRole("option", { name: "Chat", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/chat", { timeout: 90_000 });
  await t.waitFor(() => events().length >= 4, { timeout: 30_000, message: "opened and selected events" });
  t.assert.deepEqual(events().map((e) => [e.properties.action, e.properties.method, e.properties.destination ?? null]).sort(), [
    ["opened", "keyboard", null], ["opened", "pointer", null], ["selected", "keyboard", "connector"], ["selected", "pointer", "chat"],
  ]);
  // The SDK adds its own properties, all with a $ or standard names. None of them may carry what was typed.
  t.assert.ok(!/integr(?!ations|"|\/)|secret/.test(JSON.stringify(events())), "no typed text in the events");
  const own = Object.keys(events()[0].properties).filter((key) => !key.startsWith("$"));
  console.log(`    waka_quick_switcher properties: ${own.join(", ")}`);

  // Unsaved edits of a skill.
  await page.goto("/skills");
  await page.getByRole("button", { name: "Upload skill", exact: true }).first().click({ timeout: 90_000 });
  const upload = page.getByRole("dialog");
  const manifest = "---\nname: sales-brief\ndescription: Prepare a concise sales brief.\n---\n\n## First version\n\nSummarize sales.\n";
  await upload.getByTestId("skill-zip-input").setInputFiles({ name: "sales-brief.zip", mimeType: "application/zip", buffer: zipFiles([{ path: "SKILL.md", data: manifest }]) });
  await upload.getByRole("button", { name: "Upload skill" }).click();
  await page.getByRole("heading", { name: "First version" }).waitFor();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.locator("textarea").first();
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("An unsaved line.");
  const editing = page.url();
  const goChat = async () => {
    await page.keyboard.press("Control+k");
    await search.fill("chat");
    await page.keyboard.press("Enter");
    await page.getByRole("alertdialog").waitFor();
  };
  await goChat();
  await t.screenshot(page, "unsaved", { fullPage: false, caption: "With an unsaved edit the switcher asks before leaving." });
  await page.getByRole("button", { name: "Keep editing" }).click();
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
  await settle(page);
  t.assert.equal(page.url(), editing);
  t.assert.match(await editor.inputValue(), /An unsaved line\./);
  await goChat();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await page.waitForURL((url) => url.pathname === "/chat", { timeout: 90_000 });
  t.assert.deepEqual(page.errors, []);

  // A phone: no button, the shortcut still works.
  const phone = await open(t, user, SYSTEMS.Linux, { viewport: { width: 375, height: 812 } });
  await chatReady(t, phone);
  t.assert.equal(await phone.getByRole("button", { name: "Go to page" }).count(), 0);
  await t.screenshot(phone, "phone", { fullPage: false, caption: "375 px: no button for the switcher." });
  await phone.keyboard.press("Control+k");
  await phone.getByRole("combobox", { name: "Go to page" }).waitFor();
  await settle(phone);
  await t.screenshot(phone, "phone-switcher", { fullPage: false, caption: "375 px: Ctrl+K still opens the switcher." });
  const box = await phone.getByRole("dialog").boundingBox();
  t.assert.ok(box.x >= 0 && box.x + box.width <= 375, `the dialog fits: ${JSON.stringify(box)}`);
  t.assert.deepEqual(phone.errors, []);

  // The dark theme. The app has no switch for it, so set the class it styles.
  const dark = await open(t, user, SYSTEMS.macOS);
  await chatReady(t, dark);
  await dark.evaluate(() => document.documentElement.classList.add("dark"));
  await dark.keyboard.press("Meta+k");
  await dark.getByRole("combobox", { name: "Go to page" }).waitFor();
  await settle(dark);
  await t.screenshot(dark, "dark", { fullPage: false, caption: "Dark theme, macOS: the button and the open switcher." });
  t.assert.deepEqual(dark.errors, []);

  await t.api(user, "/api/auth/update-user", { method: "POST", body: { locale: "zh" } });
  const zh = await open(t, user, SYSTEMS.Windows, { locale: "zh" });
  const zhSearch = zh.getByRole("combobox", { name: "跳转到页面" });
  await zh.getByRole("button", { name: "跳转到页面" }).waitFor({ timeout: 90_000 });
  await chatReady(t, zh);
  await zh.keyboard.press("Control+k");
  await zhSearch.waitFor();
  await settle(zh);
  await t.screenshot(zh, "chinese", { fullPage: false, caption: "Chinese, Windows: the open switcher." });
  await zhSearch.fill("技能");
  t.assert.equal(await zh.getByRole("option").count(), 1);
  await zhSearch.fill("zzzz");
  await zh.getByText("没有匹配的页面").waitFor();
  await t.screenshot(zh, "chinese-empty", { fullPage: false, caption: "Chinese: nothing matches." });
  t.assert.deepEqual(zh.errors, []);
}, { timeout: 420_000 });
