/** `parent_id`, `parentId` and `parent-id` as "Parent id". */
export const appWords = (name: string) => {
  const spaced = name
    .replaceAll(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll(/[-_\s]+/g, " ")
    .trim()
    .toLowerCase();
  return `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}`;
};

/** Notion's names for what only holds the page's title and text. */
const WRAPPERS = new Set(["Pages", "Properties"]);

const labelOf = (path: ReadonlyArray<string>) =>
  path.filter((name, index) => index === path.length - 1 || !WRAPPERS.has(name)).join(" · ");

export interface AppChangeRow {
  readonly label: string;
  readonly value: string;
}

/** Everything an agent would send, one line for each value, so nothing is hidden from the person. */
export function appChangeRows(
  value: unknown,
  path: ReadonlyArray<string> = [],
): Array<AppChangeRow> {
  if (Array.isArray(value) && value.some((item) => typeof item === "object" && item !== null)) {
    return value.flatMap((item, index) =>
      appChangeRows(item, value.length === 1 ? path : [...path, String(index + 1)]),
    );
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const entries = Object.entries(value);
    if (entries.length > 0) {
      return entries.flatMap(([name, inner]) =>
        appChangeRows(inner, [...path, appWords(name) || name]),
      );
    }
  }
  const text = Array.isArray(value)
    ? value.join(", ")
    : typeof value === "object" && value !== null
      ? ""
      : String(value ?? "");
  return [{ label: labelOf(path), value: text }];
}
