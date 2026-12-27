#!/usr/bin/env node
// Renames a T3 Code source tree to Chitti, in place, so merging a new T3 Code release never
// conflicts over the product's name. docs/internals/upstream.md has the steps and what stays.
// Plain Node with no packages: it also runs on a T3 Code checkout.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const REPOSITORY = "sriram369/chitti";
const APP_ID = "io.github.sriram369.chitti";

const SKIPPED_PATHS = [
  /(^|\/)(LICENSE|NOTICE|TRADEMARK)([./]|$)/,
  /(^|\/)LICENSE\./,
  /^third-party-licenses/,
  /^pnpm-lock\.yaml$/,
  /^patches\//,
  // Written about T3 Code, by hand.
  /^(README|CONTRIBUTING|SECURITY|CODE_OF_CONDUCT|AGENTS|CLAUDE)\.md$/,
  /^docs\/internals\/upstream\.md$/,
  /^scripts\/rebrand-upstream\.mjs$/,
  // Vendor API descriptions.
  /\/schema\//,
  /\.graphql\.ts$/,
];

/** Applied in order, so a rule may count on the ones above it. */
const RULES = [
  // Addresses.
  [
    /https:\/\/t3\.codes\/install\.(sh|ps1)/g,
    `https://github.com/${REPOSITORY}/releases/latest/download/install.$1`,
  ],
  [
    /https:\/\/t3\.codes\/download(\?channel=nightly)?/g,
    `https://github.com/${REPOSITORY}/releases`,
  ],
  // The settings file a project can carry, and the page and schema that describe it.
  [
    /https:\/\/t3\.codes\/schema\/t3\.json/g,
    `https://raw.githubusercontent.com/${REPOSITORY}/main/assets/schema/chitti.json`,
  ],
  [/\bt3([.-])json\b/g, "chitti$1json"],
  // T3 Code's own repository, except in the documents that credit it.
  [/pingdotgg\/t3code/g, REPOSITORY],
  [/PingDotGG\/T3Code/g, REPOSITORY.toUpperCase()],
  [/Pingdotgg\/T3code/g, REPOSITORY.replace("s", "S").replace("c", "C")],
  [/([oO]wner|[lL]ogin)(:|\s*===) "pingdotgg"/g, `$1$2 "${REPOSITORY.split("/")[0]}"`],
  // Chitti has no website to open a thread in; the installed app answers its own address.
  [/https:\/\/app\.t3\.codes/g, "chitti://app"],
  [/snap-shot@t3\.codes/g, "snap-shot@chitti.sriram369.github.io"],
  [/noreply@t3\.codes/g, "chitti@users.noreply.github.com"],

  // Identifiers the operating system sees.
  [/com\.t3tools\.(?:T3Code|t3code)(?![A-Za-z0-9])/g, APP_ID],
  [/com\/t3tools\/(?=[A-Z])/g, `${APP_ID.replaceAll(".", "/")}/`],
  [/com\.t3tools\.(?=[A-Za-z])/g, `${APP_ID}.`],
  [/com\\\.t3tools\\\.t3code/g, APP_ID.replaceAll(".", "\\.")],

  // Settings read from the environment.
  [/T3CODE/g, "CHITTI"],

  // The product's name.
  // The second form follows an escaped NUL in a test, where there is no word boundary.
  [/(?:\b|(?<=\\u0000))T3 Code\b/g, "Chitti"],
  [/\bT3-[Cc]ode\b/g, "Chitti"],
  [/T3Code(?![a-z])/g, "Chitti"],
  [/\bT3 Connect\b/g, "Chitti Connect"],
  [/t3code/g, "chitti"],
  // Service names, which a lint rule ties to the package's name, and branch prefixes.
  [/(?<=["'`]|\/\^)t3(?=\\?\/[A-Za-z$*])/g, "chitti"],
  [/(?<=svc:|\bbin\.)t3\b/g, "chitti"],
  [/(?<=\{ )t3(?=: Schema\.String \}\))/g, "chitti"],
  // The mark on the message that connects an app shown in a chat.
  [/(?<=\{ ?)t3(?=: ?(?:MCP_APP|\$\{JSON\.stringify\(MCP_APP))/g, "chitti"],
  // A folder, and the branch a thread starts on.
  [/(?<=[A-Za-z0-9_.}*$:-][\\/]{1,2})t3(?=[\\/;])/g, "chitti"],
  [/\bt3-(?=[0-9a-f]{8}\b|fix-)/g, "chitti-"],
  // Release archives. The voice engine's builds, dated like versions, are T3's own.
  [
    /\bt3-(?=\$\{(?:version|appVersion|targetKey|input\.backend)\}|\$version|\$T3_ARCHIVE_VERSION|(?!20\d\d\.)\d+\.\d+\.\d+|install")/g,
    "chitti-",
  ],
  // What the install scripts print.
  [/(?<=%s|\$\{bold\}|\\n|bin_dir\}\/\.)t3(?=%s| up%s|\$reset| install: |\.XXXXXX)/g, "chitti"],
  [/(?<=>)t3(?=<\/code>)/g, "chitti"],
  [/(?<=name=|Chitti)(?:%20|\+)Code(?![a-z])/g, ""],
  [/(?<=\b(?:From|or|produces) )t3(?=\/)/g, "chitti"],
  // Where the app keeps its marks in a repository, and how one install finds another. Sharing
  // these with T3 Code would let either app touch the other's.
  [/(?<=refs\/|\.well-known\/)t3(?=\/|["'`\s])/g, "chitti"],
  [/(?<![A-Za-z0-9_])t3_session/g, "chitti_session"],
  // As Hermes spells the server's name, and the bold name `--version` prints.
  [/(?<=editor_)t3_\?code/g, "chitti"],
  [/(?<=x1b\[1m)t3(?=\\x1b)/g, "chitti"],
  // Also inside tool names (`mcp__t3-code__...`) and the patterns that match them.
  [/(?<![A-Za-z0-9])t3(?:[-_]|\[-_ ?\]\??)code(?![a-z])/g, "chitti"],
  [
    /\bt3-(?=(?:connect|resource-monitor|launcher|dev|desktop|server|apple-speech|kde-snap-shot|hyprland-snap-shot|update|agent)(?![a-z]))/g,
    "chitti-",
  ],
  // "T3" alone: in any language's sentences, and as the name workflow files call Chitti by.
  // Other T3 products keep theirs.
  [/(?<![A-Za-z0-9_@/.$-])T3(?![A-Za-z0-9_]|[ -]Chat| Tools| Stack| Canvas|\.CODES)/g, "Chitti"],

  [/(?<=\\n)T3(?=\.[a-z])/g, "Chitti"],

  // Names agents repeat in a chat or a project's own scripts read: tools, link addresses, the
  // values given to a worktree command. `t3-chat` is another T3 product, `t3-words` a branch
  // T3 owns, and `t3_write_pty` is compiled into a binary. Names built from parts must match too:
  // `"msg_t3_"` finds what `msg_t3_turn_${id}` made.
  [
    /(?<![A-Za-z0-9])t3([-_])(?=[a-z"'`</]|\d+"|\$\{|\(\?:|\[)(?!chat\b|words\b|write_pty\b)/g,
    "chitti$1",
  ],
  [
    /(?<![A-Za-z0-9])T3_(?=(?:PROJECT_ROOT|WORKTREE_[A-Z_]+|BOOT_SERVICE_UNIT|SERVICE_LAUNCHER_CONTEXT)\b)/g,
    "CHITTI_",
  ],
  // Where Linux mounts an AppImage: the first letters of its file name.
  [/(?<=\.mount_)T3-/g, "Chitti"],
  [/(?<=Policies\\{1,2})T3Tools\\{1,2}(?=Chitti)/g, ""],
  [/T3Tools\.Policies\.Chitti/g, "Chitti.Policies"],

  // The data folder.
  [/(?<![\w.*])\.t3(?![\w-]|\\?\.\w)/g, ".chitti"],
  [/(?<=\*\*\/|%5C)\.t3(?=\/|%5C)/g, ".chitti"],
];

/** The command. A file counting `t1, t2, t3` is not talking about it. */
const COMMAND_RULES = [
  [/(?<![\w@.$-])t3(?=\.(?:cmd|exe|mjs|tgz)\b)/g, "chitti"],
  [/(?<![\w@.$-])t3(?=@)/g, "chitti"],
  [/(?<![\w@.$/-])(?<!\b(?:const|let) )(?<!\.\.\.)t3(?= [^=:}!?&|\n])/g, "chitti"],
  [/(?<=["'`/\\])t3(?=["'`\\])/g, "chitti"],
  [/(?<=\/)t3(?=[\s"'`),;.]|$)(?!\.\w)/gm, "chitti"],
  [/(?<=--filter[ =])t3\b/g, "chitti"],
  [/(?<=")t3(?=#)/g, "chitti"],
  [/(?<=\w=)t3(?=["'`])/g, "chitti"],
  [/(?<=[a-z'] )(?<!\breturn )t3(?=[.,:;`"')\\](?!\w)|$)/gm, "chitti"],
  // Inside patterns for its path.
  [/(?<=\]|\\\/|\^)t3(?=\\\.(?:cmd|exe|mjs)|\(\?:\\\.exe|<|\$|\)\(|\[\.exe)/g, "chitti"],
  [/(?<=\/)t3(?=\[\.exe\])/g, "chitti"],
];

const FILE_NAMES = [
  [/^oxlint-plugin-t3code\//, "oxlint-plugin-chitti/"],
  [/com\.t3tools\.t3code/g, APP_ID],
  [/^t3(?=\.json$)/, "chitti"],
  [/(?<=(?:^|\/))t3(?=-(?:json\.md|sqlite-state\.|workflows\/))/, "chitti"],
];

const rename = (text, rules) =>
  rules.reduce((result, [pattern, to]) => result.replace(pattern, to), text);

const git = (cwd, ...args) =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 28 });

function renameTree(root) {
  let changed = 0;
  for (const file of git(root, "ls-files", "-z").split("\0").filter(Boolean)) {
    if (SKIPPED_PATHS.some((pattern) => pattern.test(file))) continue;
    const path = NodePath.join(root, file);
    if (!NodeFS.existsSync(path) || NodeFS.lstatSync(path).isSymbolicLink()) continue;
    const bytes = NodeFS.readFileSync(path);
    // A NUL byte near the start marks a binary file, as it does for git.
    if (!bytes.subarray(0, 8000).includes(0)) {
      const before = bytes.toString("utf8");
      const after = rename(before, [...RULES, ...(/\bt2\b/.test(before) ? [] : COMMAND_RULES)]);
      if (after !== before) {
        NodeFS.writeFileSync(path, after);
        changed += 1;
      }
    }
    const renamed = rename(file, FILE_NAMES);
    if (renamed !== file) {
      NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, renamed)), { recursive: true });
      git(root, "mv", file, renamed);
    }
  }
  console.log(`Renamed ${changed} files.`);
}

// "t3-Befehl", "t3/add-search": the command inside a translated sentence.
const TRANSLATION_RULES = [[/(?<![\w@.])t3(?=[-/])/g, "chitti"]];

function carryTranslations(root, commit) {
  const rules = [...RULES, ...COMMAND_RULES, ...TRANSLATION_RULES];
  for (const app of ["apps/web", "apps/desktop"]) {
    const folder = `${app}/src/i18n/translations`;
    const read = (name) =>
      JSON.parse(NodeFS.readFileSync(NodePath.join(root, folder, name), "utf8"));
    const original = (name) => JSON.parse(git(root, "show", `${commit}:${folder}/${name}`));

    const english = read("en.json");
    const originalEnglish = original("en.json");
    /** Renamed English text to the original keys that carried it. */
    const keysByText = new Map();
    for (const [key, value] of Object.entries(originalEnglish)) {
      const text = rename(JSON.stringify(value), rules);
      keysByText.set(text, [...(keysByText.get(text) ?? []), key]);
    }

    for (const name of NodeFS.readdirSync(NodePath.join(root, folder))) {
      if (name === "en.json") continue;
      const current = read(name);
      const originalTranslations = original(name);
      const missing = [];
      const next = {};
      for (const [key, value] of Object.entries(english)) {
        // The same English can mean two things, so a translation that is there is never replaced.
        if (key in current && JSON.stringify(current[key]) !== JSON.stringify(value)) {
          next[key] = current[key];
          continue;
        }
        const from =
          key in originalTranslations
            ? key
            : keysByText.get(JSON.stringify(value))?.find((k) => k in originalTranslations);
        if (from !== undefined) {
          next[key] = JSON.parse(rename(JSON.stringify(originalTranslations[from]), rules));
        } else {
          // Generating fills a new text in with the English.
          next[key] = current[key] ?? value;
          if (JSON.stringify(next[key]) === JSON.stringify(value)) missing.push(value);
        }
      }
      NodeFS.writeFileSync(NodePath.join(root, folder, name), `${JSON.stringify(next, null, 2)}\n`);
      console.log(`${folder}/${name}: ${missing.length} to translate`);
      if (name === "de.json")
        for (const value of missing) console.log(`  ${JSON.stringify(value)}`);
    }
  }
}

const [first, second] = process.argv.slice(2);
if (first === "--translations") {
  if (!second) throw new Error("Usage: rebrand-upstream.mjs --translations <commit>");
  carryTranslations(NodePath.resolve("."), second);
} else {
  renameTree(NodePath.resolve(first ?? "."));
}
