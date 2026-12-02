/**
 * ?debug=<categories> in the address: more diagnostics for the categories named, comma-separated
 * (`?debug=xr`), or for all of them (`?debug=*`). docs/debugging.md says what each one does.
 *
 * What it may do, so that a link with ?debug in it gives whoever sent it nothing:
 *  - observe only: collect and show more of what happens, never change what the application does or
 *    allows (a feature that application.json turns off stays off);
 *  - what it collects stays in the page, unless a server says that it takes it (SlicerWeb's own dev
 *    and serve: web/vite.xr.ts); the address never names where anything is sent;
 *  - nothing, in an application whose application.json makes developer mode unavailable.
 */
import { appConfig } from "./appConfig";

/** The categories there are. */
export const DEBUG_CATEGORIES = ["xr"] as const;
export type DebugCategory = (typeof DEBUG_CATEGORIES)[number];

/** The categories that the address turns on, for this application. Read once the application's
 *  configuration has been (loadAppConfig). */
export function debugCategories(search = location.search, features = appConfig.features): Set<DebugCategory> {
  const asked = new URLSearchParams(search).getAll("debug")
    .flatMap((value) => value.split(","))
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  const on = new Set<DebugCategory>();
  if (!asked.length) return on;
  if (features.developerMode === "unavailable") {
    console.info("?debug is not available in this application (its developer mode is unavailable)");
    return on;
  }
  for (const name of asked) {
    if (name === "*") DEBUG_CATEGORIES.forEach((c) => on.add(c));
    else if ((DEBUG_CATEGORIES as readonly string[]).includes(name)) on.add(name as DebugCategory);
    else console.warn(`?debug: no category ${name} (there are: ${DEBUG_CATEGORIES.join(", ")})`);
  }
  return on;
}
