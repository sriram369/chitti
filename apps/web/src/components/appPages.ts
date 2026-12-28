export type AppSection = "agents" | "threads";

/**
 * Every entry of the rail, and the list the sidebar shows beside its page. A new entry does not
 * type-check until it is here. Null for a page that opens over another one and keeps its list.
 */
const RAIL_PAGES = {
  "/agents": "agents",
  "/dashboard": "agents",
  "/": "threads",
  "/automations": "agents",
  "/apps": "agents",
  "/workflows": "threads",
  "/usage": null,
  "/crm": "agents",
  "/email": "agents",
  "/calendar": "agents",
  "/coming-soon": "agents",
  "/settings": null,
} as const satisfies Record<string, AppSection | null>;

export type RailTarget = keyof typeof RAIL_PAGES;

const isRailTarget = (path: string): path is RailTarget => Object.hasOwn(RAIL_PAGES, path);

/** The rail entry a page belongs to. Null for a chat, which can be in either list. */
export function railTargetOf(pathname: string): RailTarget | null {
  const first = `/${pathname.split("/")[1] ?? ""}`;
  return isRailTarget(first) ? first : null;
}

/** The list a page always shows. Null when it depends on more than the page. */
export function sectionOfPage(pathname: string): AppSection | null {
  if (/^\/rooms(\/|$)/.test(pathname)) return "agents";
  const target = railTargetOf(pathname);
  return target === null ? null : RAIL_PAGES[target];
}
