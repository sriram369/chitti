export const AGENT_AVATAR_HEADS = ["round", "square", "dome", "wide"] as const;
export const AGENT_AVATAR_EYES = ["dots", "visor", "bars", "happy"] as const;
export const AGENT_AVATAR_COLORS = ["lake", "lilac", "lime", "yellow", "pink", "mint"] as const;

export interface AgentAvatarParts {
  readonly head: (typeof AGENT_AVATAR_HEADS)[number];
  readonly eyes: (typeof AGENT_AVATAR_EYES)[number];
  readonly color: (typeof AGENT_AVATAR_COLORS)[number];
}

const DEFAULT_PARTS: AgentAvatarParts = { head: "round", eyes: "dots", color: "lake" };

const known = <T extends string>(options: readonly T[], value: string | undefined, fallback: T) =>
  options.find((option) => option === value) ?? fallback;

/** An unknown part draws as the default one, so a face saved by a newer version still shows. */
export function parseAgentAvatar(token: string): AgentAvatarParts {
  const [head, eyes, color] = token.split("-");
  return {
    head: known(AGENT_AVATAR_HEADS, head, DEFAULT_PARTS.head),
    eyes: known(AGENT_AVATAR_EYES, eyes, DEFAULT_PARTS.eyes),
    color: known(AGENT_AVATAR_COLORS, color, DEFAULT_PARTS.color),
  };
}

export function agentAvatarToken({ head, eyes, color }: AgentAvatarParts): string {
  return `${head}-${eyes}-${color}`;
}

/** The face a new agent starts with: a different look for each of the first agents made. */
export function suggestedAgentAvatar(agentCount: number): AgentAvatarParts {
  const pick = <T>(options: readonly T[], step: number): T => options[step % options.length]!;
  return {
    head: pick(AGENT_AVATAR_HEADS, agentCount),
    eyes: pick(AGENT_AVATAR_EYES, agentCount + Math.floor(agentCount / 4)),
    color: pick(AGENT_AVATAR_COLORS, agentCount),
  };
}
