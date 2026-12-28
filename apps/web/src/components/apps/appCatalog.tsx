import type { ChittiClaudeAppId, ChittiMcpAppId } from "@t3tools/contracts/chittiApps";
import { msg } from "gt-react";
import type { ReactNode } from "react";

import gmailLogo from "../../assets/gmail.svg";
import googleCalendarLogo from "../../assets/google-calendar.svg";
import { GitHubIcon, LinearIcon, NotionIcon } from "../Icons";

export type AppId = ChittiMcpAppId | ChittiClaudeAppId | "github";

export interface App {
  readonly id: AppId;
  readonly name: string;
  /** What agents can do with it, in one line. */
  readonly line: string;
  readonly logo: ReactNode;
}

/** An app is listed once a real sign-in and a real call with it have worked. */
export const APPS: ReadonlyArray<App> = [
  {
    id: "gmail",
    name: "Gmail",
    line: msg("Find emails, write answers and send them once you allow it."),
    logo: <img src={gmailLogo} alt="" className="size-5" />,
  },
  {
    id: "google-calendar",
    name: "Google Calendar",
    line: msg("See your day, find a free hour and plan meetings."),
    logo: <img src={googleCalendarLogo} alt="" className="size-6" />,
  },
  {
    id: "notion",
    name: "Notion",
    line: msg("Read your pages and databases, and write new ones."),
    logo: <NotionIcon className="size-5" />,
  },
  {
    id: "linear",
    name: "Linear",
    line: msg("Look up issues and projects, and add or change them."),
    logo: <LinearIcon className="size-5" />,
  },
  {
    id: "github",
    name: "GitHub",
    line: msg("Work with your repositories, issues and pull requests."),
    logo: <GitHubIcon className="size-5" />,
  },
];

export const appNamed = (id: AppId): App => APPS.find((app) => app.id === id) ?? APPS[0]!;
