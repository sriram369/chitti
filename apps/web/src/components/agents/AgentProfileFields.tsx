import {
  CHITTI_AGENT_DESIGNATION_MAX_LENGTH,
  CHITTI_AGENT_NAME_MAX_LENGTH,
} from "@t3tools/contracts/chittiAgent";
import { T, useGT, useMessages, msg } from "gt-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  AGENT_AVATAR_COLORS,
  AGENT_AVATAR_EYES,
  AGENT_AVATAR_HEADS,
  agentAvatarToken,
  parseAgentAvatar,
  type AgentAvatarParts,
} from "@t3tools/shared/agentAvatar";
import { AgentAvatar } from "./AgentAvatar";

export interface AgentProfile {
  readonly name: string;
  readonly designation: string;
  readonly avatar: string;
}

export function isAgentProfileComplete({ name, designation }: AgentProfile): boolean {
  return name.trim().length > 0 && designation.trim().length > 0;
}

const HEAD_LABELS = {
  round: msg("Round head"),
  square: msg("Square head"),
  dome: msg("Dome head"),
  wide: msg("Wide head"),
};
const EYES_LABELS = {
  dots: msg("Dot eyes"),
  visor: msg("Visor"),
  bars: msg("Bar eyes"),
  happy: msg("Happy eyes"),
};
const COLOR_LABELS = {
  lake: msg("Blue"),
  lilac: msg("Lilac"),
  lime: msg("Lime"),
  yellow: msg("Yellow"),
  pink: msg("Pink"),
  mint: msg("Mint"),
};

function FaceOption({
  label,
  selected,
  avatar,
  onSelect,
}: {
  readonly label: string;
  readonly selected: boolean;
  readonly avatar: AgentAvatarParts;
  readonly onSelect: () => void;
}) {
  return (
    <Button
      size="icon-xl"
      variant="ghost"
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span
        className={cn(
          "flex rounded-full",
          selected && "ring-2 ring-foreground ring-offset-2 ring-offset-popover",
        )}
      >
        <AgentAvatar avatar={agentAvatarToken(avatar)} size="sm" />
      </span>
    </Button>
  );
}

function FaceRow({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="-mx-1 flex flex-wrap gap-1">
      {children}
    </div>
  );
}

interface ProfilePartProps {
  readonly value: AgentProfile;
  readonly onChange: (value: AgentProfile) => void;
}

export function AgentNameFields({ value, onChange }: ProfilePartProps) {
  const gt = useGT();
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="agent-name">
          <T>Name</T>
        </Label>
        <Input
          id="agent-name"
          autoComplete="off"
          maxLength={CHITTI_AGENT_NAME_MAX_LENGTH}
          placeholder={gt({ context: "example of a name for an AI agent" })`Maya`}
          value={value.name}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="agent-designation">
          <T>Designation</T>
        </Label>
        <Input
          id="agent-designation"
          autoComplete="off"
          maxLength={CHITTI_AGENT_DESIGNATION_MAX_LENGTH}
          placeholder={gt({ context: "example of a job title" })`Research lead`}
          value={value.designation}
          onChange={(event) => onChange({ ...value, designation: event.target.value })}
        />
      </div>
    </>
  );
}

export function AgentFaceFields({ value, onChange }: ProfilePartProps) {
  const gt = useGT();
  const m = useMessages();
  const face = parseAgentAvatar(value.avatar);
  const setFace = (part: Partial<AgentAvatarParts>) =>
    onChange({ ...value, avatar: agentAvatarToken({ ...face, ...part }) });
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm/4 font-medium">
        <T>Face</T>
      </span>
      <div className="flex flex-col gap-1">
        <FaceRow label={gt`Head`}>
          {AGENT_AVATAR_HEADS.map((head) => (
            <FaceOption
              key={head}
              label={m(HEAD_LABELS[head])}
              selected={face.head === head}
              avatar={{ ...face, head }}
              onSelect={() => setFace({ head })}
            />
          ))}
        </FaceRow>
        <FaceRow label={gt`Eyes`}>
          {AGENT_AVATAR_EYES.map((eyes) => (
            <FaceOption
              key={eyes}
              label={m(EYES_LABELS[eyes])}
              selected={face.eyes === eyes}
              avatar={{ ...face, eyes }}
              onSelect={() => setFace({ eyes })}
            />
          ))}
        </FaceRow>
        <FaceRow label={gt`Color`}>
          {AGENT_AVATAR_COLORS.map((color) => (
            <FaceOption
              key={color}
              label={m(COLOR_LABELS[color])}
              selected={face.color === color}
              avatar={{ ...face, color }}
              onSelect={() => setFace({ color })}
            />
          ))}
        </FaceRow>
      </div>
    </div>
  );
}

export function AgentProfileFields({ value, onChange }: ProfilePartProps) {
  return (
    <>
      <div className="flex items-center gap-5">
        <AgentAvatar avatar={value.avatar} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <AgentNameFields value={value} onChange={onChange} />
        </div>
      </div>
      <AgentFaceFields value={value} onChange={onChange} />
    </>
  );
}
