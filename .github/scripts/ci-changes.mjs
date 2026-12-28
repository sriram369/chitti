// Prints which CI jobs a change needs, one `job=true` or `job=false` a line. Changed paths come in on
// stdin, separated by NUL as `git diff -z` prints them. Lint always runs, so it is not listed here.
import * as NodeFS from "node:fs";

const JOBS = ["rust", "build", "packages", "web", "server"];
/** The Rust programs read nothing of the JavaScript packages. */
const NO_RUST = JOBS.filter((job) => job !== "rust");

/**
 * The first match wins. A path that matches nothing runs every job, such as those in `native/`,
 * which tests of every app read.
 */
const RULES = [
  [
    /^docs\/|^[^/]+\.md$|^LICENSE$|^\.github\/(ISSUE_TEMPLATE\/|CODEOWNERS$|dependabot\.yml$|.*\.md$)/,
    [],
  ],
  [/^apps\/web\//, ["build", "packages", "web"]],
  [/^apps\/desktop\//, ["build", "packages"]],
  [/^apps\/server\//, ["build", "packages", "server"]],
  [/^packages\//, NO_RUST],
];

export function jobsFor(paths) {
  const needed = new Set();
  for (const path of paths) {
    // A package's own list of what it uses can change what every other package gets.
    const jobs = path.endsWith("package.json")
      ? NO_RUST
      : (RULES.find(([at]) => at.test(path))?.[1] ?? JOBS);
    for (const job of jobs) needed.add(job);
  }
  return JOBS.map((job) => [job, needed.has(job)]);
}

if (process.argv[1]?.endsWith("ci-changes.mjs")) {
  const paths = NodeFS.readFileSync(0, "utf8").split("\0").filter(Boolean);
  // An empty list means the change could not be read, not that nothing changed.
  for (const [job, needed] of jobsFor(paths.length > 0 ? paths : ["?"])) {
    console.log(`${job}=${needed}`);
  }
}
