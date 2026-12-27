import { useAtomValue } from "@effect/atom-react";
import { readWorkflowQuestion } from "@t3tools/client-runtime/workflows";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { workflowQuestionKey } from "@t3tools/contracts/workflow";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { serverEnvironment } from "~/state/server";
import { useWorkflowEnvironmentIds } from "../workflows/useWorkflowEnvironmentIds";

export interface WaitingWorkflow {
  readonly key: string;
  readonly at: string;
  readonly environmentId: EnvironmentId;
  readonly runId: string;
  readonly title: string;
  /** What it asks, or null when the run is paused. */
  readonly question: string | null;
  readonly detail: string | null;
}

/** Open workflow questions and paused runs, which the Workflows page lists under Needs you. */
export function useWaitingWorkflows(): ReadonlyArray<WaitingWorkflow> {
  const environmentIds = useWorkflowEnvironmentIds();
  return useAtomValue(serverEnvironment.workflowsLiveAcross(JSON.stringify(environmentIds)))
    .flatMap(({ environmentId, result }) => {
      const snapshot = AsyncResult.getOrElse(result, () => null);
      if (snapshot === null) return [];
      const runs = new Map(snapshot.runs.map((run) => [run.runId, run]));
      const asking = snapshot.questions.map((question): WaitingWorkflow => {
        const run = runs.get(question.runId);
        const { title, body } = readWorkflowQuestion(question);
        return {
          key: `${environmentId}:${workflowQuestionKey(question)}`,
          at: question.askedAt,
          environmentId,
          runId: question.runId,
          title: run?.title ?? question.runId,
          question: title,
          detail: body,
        };
      });
      const paused = snapshot.runs.flatMap((run): WaitingWorkflow[] =>
        run.status !== "paused"
          ? []
          : [
              {
                key: `${environmentId}:${run.runId}`,
                at: run.updatedAt,
                environmentId,
                runId: run.runId,
                title: run.title,
                question: null,
                detail: run.detail,
              },
            ],
      );
      return [...asking, ...paused];
    })
    .toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
