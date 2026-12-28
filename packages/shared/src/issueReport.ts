const NEW_ISSUE_URL = "https://github.com/sriram369/chitti/issues/new";
/** GitHub refuses addresses past about 8 kB, and text grows once it is escaped. */
const MAX_ERROR_URL_CHARS = 5_500;

const REMOVED = "[removed]";
const SECRET_PREFIXES =
  /\b(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|github_pat|glpat|xox[a-z]|ya29|AKIA|AIza)[-_.]?[\w.-]{8,}/g;

/**
 * Takes out what a public issue must not show: hosts, address parameters, files outside the app,
 * email addresses, keys, and the names passed in. It removes too much rather than too little.
 */
export function removePrivateDetails(text: string, names: ReadonlyArray<string> = []): string {
  const cleaned = text
    // The app's own files show where it broke, but not where the person keeps the app.
    .replace(/(?:file:\/\/)?(?:\/|\b[A-Z]:\\)[^\n'"()]*?[\\/]app\.asar\b/g, "app.asar")
    .replace(/\b[a-z][\w+.-]*:\/\/[^\s/?#'"()]+/gi, "")
    .replace(/[?#][^\s'"()]*=[^\s'"()]*?((?::\d+){1,2})?(?=[\s'"()]|$)/gm, "$1")
    // A folder's name can hold spaces, so everything up to a quote, bracket or colon goes.
    .replace(
      /(?:\/(?:Users|home|root|Volumes|mnt|media|private|tmp|var)\/|~\/|\b[A-Z]:[\\/]|\\\\)[^\n'"`():]*/g,
      "[file]",
    )
    .replace(/[^\s@'"<>(),;:]+@[^\s@'"<>(),;:]+\.[a-z]{2,}/gi, "[email]")
    .replace(/\b(bearer|basic)\s+[^\s'",]+/gi, `$1 ${REMOVED}`)
    .replace(
      /((?:api[-_ ]?key|token|secret|password|passwd|authorization|cookie)["']?\s*[:=]\s*)("[^"\n]*"|'[^'\n]*'|(?!bearer|basic)[^\s,}]+)/gi,
      `$1${REMOVED}`,
    )
    .replace(SECRET_PREFIXES, REMOVED)
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{32,}\b/gi, REMOVED);
  return names.reduce(
    (result, name) =>
      name.length < 3
        ? result
        : result.replace(
            new RegExp(`(?<!\\w)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, "gi"),
            "[name]",
          ),
    cleaned,
  );
}

export interface IssueReport {
  readonly title: string;
  readonly version: string;
  readonly system: string;
  readonly error: string;
  /** Names to take out of the error, such as the computer account's. */
  readonly names?: ReadonlyArray<string>;
}

/** A new public issue with the error filled in. The person reads it on GitHub and sends it there. */
export function issueReportUrl(report: IssueReport): string {
  const points = Array.from(removePrivateDetails(report.error, report.names).trim());
  let kept = 0;
  for (let size = 0; kept < points.length; kept += 1) {
    // A lone surrogate can't be escaped.
    size += encodeURIComponent(points[kept]!.toWellFormed()).length;
    if (size > MAX_ERROR_URL_CHARS) break;
  }
  const error = points.slice(0, kept).join("").toWellFormed();
  const url = new URL(NEW_ISSUE_URL);
  url.search = new URLSearchParams({
    template: "app_error.yml",
    title: report.title,
    error: kept < points.length ? `${error}\n[cut]` : error,
    version: report.version,
    system: report.system,
  }).toString();
  return url.href;
}
