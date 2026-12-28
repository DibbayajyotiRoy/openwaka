import * as React from "react";

import { isApple } from "@/lib/shortcuts";

const subscribe = () => () => {};

/** Whether shortcuts use Command. The server does not know the device and assumes Control. */
export function useApple() {
  return React.useSyncExternalStore(subscribe, () => isApple(navigator.platform), () => false);
}
