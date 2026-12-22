import type { Tab } from "../state/tabsStore";

/** Auto-collapse the right-hand Inspector on non-table tabs (SQL, ERD, lobby, etc.)
 *  while honoring the user's preferred open/closed state for table tabs. */
export function inspectorVisibleForTab(kind: Tab["kind"] | undefined, tableWanted: boolean): boolean {
  return kind === "table" ? tableWanted : false;
}
