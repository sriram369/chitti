import { issueReportUrl } from "@t3tools/shared/issueReport";

import type * as DesktopEnvironment from "./DesktopEnvironment.ts";

type Environment = DesktopEnvironment.DesktopEnvironment["Service"];

function describeSystem({ platform, processArch }: Environment): string {
  const version = process.getSystemVersion();
  switch (platform) {
    case "darwin":
      return `Mac (${processArch === "arm64" ? "Apple silicon" : "Intel"}), macOS ${version}`;
    case "win32":
      return `Windows ${version} (${processArch})`;
    default:
      return `Linux ${version} (${processArch})`;
  }
}

export const desktopIssueReportUrl = (
  environment: Environment,
  report: { readonly title: string; readonly error: string },
) =>
  issueReportUrl({
    ...report,
    version: environment.appVersion,
    system: describeSystem(environment),
    names: [environment.path.basename(environment.homeDirectory)],
  });
