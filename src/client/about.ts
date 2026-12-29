import { initCopyTriggers } from "./clipboard.ts";
import { mountReadingRail } from "./reading-rail.ts";

export function mountAbout(mainEl: HTMLElement, signal: AbortSignal): void {
  mountReadingRail(signal);
  initCopyTriggers(mainEl, signal);
}
