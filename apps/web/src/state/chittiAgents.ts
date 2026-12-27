import { useAtomValue } from "@effect/atom-react";
import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { primaryEnvironmentIdAtom } from "./primaryEnvironment";
import { useEnvironmentQuery } from "./query";
import { serverEnvironment } from "./server";

const NO_AGENTS: ReadonlyArray<ChittiAgent> = [];

export interface ChittiAgentsView {
  readonly environmentId: EnvironmentId | null;
  /** Null until the first list arrives. */
  readonly all: ReadonlyArray<ChittiAgent> | null;
  readonly active: ReadonlyArray<ChittiAgent>;
  readonly archived: ReadonlyArray<ChittiAgent>;
  readonly error: string | null;
  readonly refresh: () => void;
}

/** Agents live on the computer this app belongs to, so only its own server is asked. */
export function useChittiAgents(): ChittiAgentsView {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.chittiAgentsLive({ environmentId, input: {} }),
  );
  const all = query.data?.agents ?? null;
  return {
    environmentId,
    all,
    active: all?.filter((agent) => agent.archivedAt === null) ?? NO_AGENTS,
    archived: all?.filter((agent) => agent.archivedAt !== null) ?? NO_AGENTS,
    error: query.error,
    refresh: query.refresh,
  };
}

export function useChittiAgentForThread(ref: ScopedThreadRef | null): ChittiAgent | null {
  const { environmentId, all } = useChittiAgents();
  if (ref === null || ref.environmentId !== environmentId) return null;
  return all?.find((agent) => agent.threadId === ref.threadId) ?? null;
}

/** Agents have their own list, so the threads list leaves out the folders they work in. */
export function useChittiAgentProjectKeys(): ReadonlySet<string> {
  const { environmentId, all } = useChittiAgents();
  return new Set(
    all?.flatMap(({ projectId }) => (projectId === null ? [] : [`${environmentId}:${projectId}`])),
  );
}
