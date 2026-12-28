import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { parseAgentAvatar, type AgentAvatarParts } from "@t3tools/shared/agentAvatar";

const COLOR_CLASS: Record<AgentAvatarParts["color"], string> = {
  lake: "bg-[#8fe9ff]",
  lilac: "bg-[#cdbbff]",
  lime: "bg-[#cdf07c]",
  yellow: "bg-[#ffdc6b]",
  pink: "bg-[#ffb8d2]",
  mint: "bg-[#94ecc4]",
};

const HEAD: Record<AgentAvatarParts["head"], ReactNode> = {
  round: <rect x="11" y="15" width="26" height="22" rx="11" />,
  square: <rect x="12" y="15" width="24" height="22" rx="5" />,
  dome: <path d="M12 26a12 12 0 0 1 24 0v7a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z" />,
  wide: <rect x="9" y="17" width="30" height="19" rx="7" />,
};

const EYES: Record<AgentAvatarParts["eyes"], ReactNode> = {
  dots: (
    <>
      <circle cx="19.5" cy="26" r="2.4" />
      <circle cx="28.5" cy="26" r="2.4" />
    </>
  ),
  visor: <rect x="16" y="23.4" width="16" height="5.2" rx="2.6" />,
  bars: (
    <>
      <rect x="18" y="22.6" width="3" height="7" rx="1.5" />
      <rect x="27" y="22.6" width="3" height="7" rx="1.5" />
    </>
  ),
  happy: (
    <g fill="none" stroke="var(--color-white)" strokeWidth="2.4" strokeLinecap="round">
      <path d="M16.8 27.4a2.8 2.8 0 0 1 5.6 0" />
      <path d="M25.6 27.4a2.8 2.8 0 0 1 5.6 0" />
    </g>
  ),
};

const SIZE_CLASS = {
  xs: "size-5",
  sm: "size-8",
  md: "size-11",
  lg: "size-20",
  xl: "size-32",
} as const;

/** The agent's name is always beside the face, so the drawing is hidden from screen readers. */
export function AgentAvatar({
  avatar,
  size = "md",
  className,
}: {
  readonly avatar: string;
  readonly size?: keyof typeof SIZE_CLASS;
  readonly className?: string;
}) {
  const { head, eyes, color } = parseAgentAvatar(avatar);
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full",
        SIZE_CLASS[size],
        COLOR_CLASS[color],
        className,
      )}
    >
      <svg viewBox="0 0 48 48" className="size-full">
        <g fill="var(--color-neutral-900)">
          <rect x="23" y="9.5" width="2" height="6" />
          <circle cx="24" cy="9" r="2.4" />
          {HEAD[head]}
        </g>
        <g fill="var(--color-white)">{EYES[eyes]}</g>
      </svg>
    </span>
  );
}
