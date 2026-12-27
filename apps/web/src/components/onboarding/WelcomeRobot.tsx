import { cn } from "../../lib/utils";

/**
 * Chitti's face through setup. It is decoration beside a heading, so screen readers skip it, and
 * with reduced motion it is simply awake.
 */
export function WelcomeRobot({
  mood,
  size = "md",
}: {
  // "waking" plays once when it appears: the light comes on, then the eyes open.
  readonly mood: "waking" | "awake" | "looking" | "happy";
  readonly size?: "md" | "lg";
}) {
  const waking = mood === "waking";
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-message-action shadow-message-action/40 shadow-xl",
        size === "lg" ? "size-40" : "size-20",
        waking && "motion-safe:animate-robot-light",
      )}
    >
      <svg viewBox="0 0 48 48" className="size-full">
        <g className={cn(waking && "motion-safe:animate-robot-hop")}>
          <g fill="var(--color-neutral-900)">
            <rect x="23" y="9.5" width="2" height="6" />
            <circle cx="24" cy="9" r="2.4" />
            <rect x="11" y="15" width="26" height="22" rx="10" />
          </g>
          {mood === "happy" ? (
            <g fill="none" stroke="var(--color-white)" strokeWidth="2.4" strokeLinecap="round">
              <path d="M16.8 27.4a2.8 2.8 0 0 1 5.6 0" />
              <path d="M25.6 27.4a2.8 2.8 0 0 1 5.6 0" />
            </g>
          ) : (
            <g className={cn(mood === "looking" && "motion-safe:animate-robot-look")}>
              <g
                fill="var(--color-white)"
                className={cn(
                  "origin-center [transform-box:fill-box]",
                  waking ? "motion-safe:animate-robot-wake" : "motion-safe:animate-robot-blink",
                )}
              >
                <rect x="17.4" y="22.6" width="4.2" height="7" rx="2.1" />
                <rect x="26.4" y="22.6" width="4.2" height="7" rx="2.1" />
              </g>
            </g>
          )}
        </g>
      </svg>
    </span>
  );
}
