import assert from "node:assert/strict";
import { test } from "node:test";
import { isApple, isSendShortcut, isShortcut, shortcutLabel } from "./shortcuts";
import { alternateSend } from "./web-chat-queue";

// navigator.platform on macOS.
const platforms = ["MacIntel", "iPad", "iPhone"];
const apple = isApple(platforms[0]);

function press(init: Partial<Parameters<typeof isShortcut>[0]>) {
  return { key: "", code: "", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, isComposing: false, keyCode: 0, ...init };
}

// Quick switcher and sidebar. The last value is the letter a Russian layout types on that key.
const shortcuts = [["k", "KeyK", "л"], ["b", "KeyB", "и"]] as const;

test("macOS platforms use Command", () => {
  for (const platform of platforms) assert.equal(isApple(platform), true, platform);
});

test("Command+K opens the quick switcher and Command+B toggles the sidebar", () => {
  for (const [letter, code, russian] of shortcuts) {
    const hit = (init: Parameters<typeof press>[0]) => isShortcut(press({ key: letter, code, metaKey: true, ...init }), letter, apple);
    assert.equal(hit({}), true);
    assert.equal(hit({ key: letter.toUpperCase() }), true, "caps lock");
    assert.equal(hit({ key: russian }), true, "Cyrillic layout");
    assert.equal(hit({ metaKey: false }), false, "letter alone");
    assert.equal(hit({ metaKey: false, ctrlKey: true }), false, "other modifier");
    assert.equal(hit({ ctrlKey: true }), false, "both modifiers");
    assert.equal(hit({ shiftKey: true }), false, "Shift");
    assert.equal(hit({ altKey: true }), false, "Alt");
    assert.equal(hit({ metaKey: false, ctrlKey: true, altKey: true }), false, "AltGr");
    assert.equal(hit({ key: undefined }), false, "autofill keydown without a key");
    assert.equal(hit({ isComposing: true }), false, "IME composing");
    assert.equal(hit({ keyCode: 229 }), false, "IME key code 229");
  }
});

test("a Latin layout such as Dvorak counts by the letter, not the position", () => {
  for (const [letter] of shortcuts) {
    assert.equal(isShortcut(press({ key: letter, code: "KeyV", metaKey: true }), letter, apple), true);
    assert.equal(isShortcut(press({ key: "t", code: `Key${letter.toUpperCase()}`, metaKey: true }), letter, apple), false);
  }
});

test("Control+K and Control+B stay with macOS text editing", () => {
  for (const [key, code] of [["k", "KeyK"], ["b", "KeyB"]] as const) {
    assert.equal(isShortcut(press({ key, code, ctrlKey: true }), key, apple), false);
  }
});

test("Command+Enter sends and Command+Shift+Enter switches the send mode, never both", () => {
  const enter = press({ key: "Enter", code: "Enter", metaKey: true });
  assert.equal(isSendShortcut(enter), true);
  assert.equal(alternateSend(enter), false);
  const shifted = { ...enter, shiftKey: true };
  assert.equal(isSendShortcut(shifted), false);
  assert.equal(alternateSend(shifted), true);
  assert.equal(isSendShortcut({ ...enter, metaKey: false }), false);
  assert.equal(isSendShortcut({ ...enter, altKey: true }), false);
  assert.equal(isSendShortcut({ ...enter, isComposing: true }), false);
  assert.equal(isSendShortcut({ ...enter, keyCode: 229 }), false);
});

test("macOS labels", () => {
  assert.equal(shortcutLabel("K", apple), "⌘K");
  assert.equal(shortcutLabel("B", apple), "⌘B");
});
