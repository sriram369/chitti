/**
 * One look for each calendar, in turn. The person's own calendar gets the first. Mixed with the
 * card, so the lines of the hours do not show through.
 */
export const CALENDAR_LOOK = [
  "bg-[color-mix(in_srgb,var(--info)_12%,var(--card))] text-info-foreground [:hover,[data-popup-open]]:bg-[color-mix(in_srgb,var(--info)_20%,var(--card))]",
  "bg-[color-mix(in_srgb,var(--success)_12%,var(--card))] text-success-foreground [:hover,[data-popup-open]]:bg-[color-mix(in_srgb,var(--success)_20%,var(--card))]",
  "bg-[color-mix(in_srgb,var(--guest)_12%,var(--card))] text-guest-foreground [:hover,[data-popup-open]]:bg-[color-mix(in_srgb,var(--guest)_20%,var(--card))]",
  "bg-[color-mix(in_srgb,var(--warning)_14%,var(--card))] text-warning-foreground [:hover,[data-popup-open]]:bg-[color-mix(in_srgb,var(--warning)_24%,var(--card))]",
] as const;

export const CALENDAR_DOT = ["bg-info", "bg-success", "bg-guest", "bg-warning"] as const;
