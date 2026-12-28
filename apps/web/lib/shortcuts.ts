type KeyPress = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "isComposing" | "keyCode">;

/** Whether a `navigator.platform` belongs to an Apple device. An iPad says `MacIntel`. */
export function isApple(platform: string) {
  return /^(Mac|iPhone|iPad|iPod)/.test(platform);
}

/** The key belongs to an input method, such as one for Chinese or Japanese. Safari ends a composition with key code 229 alone. */
export function isComposing(event: Pick<KeyPress, "isComposing" | "keyCode">) {
  return event.isComposing || event.keyCode === 229;
}

/**
 * Command and the letter on Apple devices, Control and the letter elsewhere. On a Mac, Control+K and Control+B edit text.
 * A layout without Latin letters, such as Russian, counts by the position of the key.
 */
export function isShortcut(event: KeyPress, letter: "b" | "k", apple: boolean) {
  if (isComposing(event) || event.shiftKey || event.altKey) return false;
  if (event.metaKey !== apple || event.ctrlKey === apple) return false;
  // Browsers send a keydown without a key when they fill in a form.
  const key = event.key?.toLowerCase() ?? "";
  return key === letter || (/[^\x00-\x7f]/.test(key) && event.code === `Key${letter.toUpperCase()}`);
}

/** Command/Control+Enter sends the draft as it stands, also while a menu of skills or commands is open. */
export function isSendShortcut(event: KeyPress) {
  return !isComposing(event) && event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey;
}

export function shortcutLabel(key: string, apple: boolean) {
  return apple ? `⌘${key}` : `Ctrl+${key}`;
}
