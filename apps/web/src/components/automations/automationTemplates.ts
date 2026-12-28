import { msg } from "gt-react";
import {
  CalendarCheckIcon,
  ContactRoundIcon,
  type LucideIcon,
  MailIcon,
  SunIcon,
} from "lucide-react";

import type { AutomationDays } from "./automations.logic";

export interface AutomationTemplate {
  readonly id: "morning-summary" | "inbox-summary" | "customer-follow-ups" | "friday-report";
  readonly icon: LucideIcon;
  readonly title: string;
  readonly description: string;
  /** What the agent is told each time. The person can change it before turning it on. */
  readonly prompt: string;
  readonly days: AutomationDays;
  readonly timeOfDay: string;
  /** It has nothing to read until an account is connected and open to agents. */
  readonly needsEmail?: true;
}

export const AUTOMATION_TEMPLATES: ReadonlyArray<AutomationTemplate> = [
  {
    id: "morning-summary",
    icon: SunIcon,
    title: msg("Morning summary"),
    description: msg("Start the day knowing what matters and what waits for you."),
    prompt: msg(
      "Write my morning summary: at most ten short lines, the most important first. Look at new email that needs an answer, customers with a next step due today or earlier, unpaid payments, and what is still open between us. Leave out what you have no access to and what has nothing new. Only read and report: don't change anything. If the day looks quiet, say so in one line.",
    ),
    days: "weekdays",
    timeOfDay: "08:00",
  },
  {
    id: "inbox-summary",
    icon: MailIcon,
    title: msg("Inbox summary"),
    description: msg("Know which emails need you, with answers already drafted."),
    prompt: msg(
      "Go through the email that came in since your last inbox summary, or in the last 24 hours if this is the first one, even if you told me about it elsewhere. List what needs an answer from me first, with who it is from and what they want in one line each. Then list what is good to know. Only count the rest. Write a draft for each email that needs a simple answer, and tell me which ones you drafted. If nothing came in, say so in one line.",
    ),
    days: "weekdays",
    timeOfDay: "16:00",
    needsEmail: true,
  },
  {
    id: "customer-follow-ups",
    icon: ContactRoundIcon,
    title: msg("Customer follow-ups"),
    description: msg("See each week who to call or write to, and why."),
    prompt: msg(
      "Look through my customers and list who I should follow up with this week, the most important first. Give the name, why now, and what I could say, in one or two lines each. Include next steps that are due, payments that are late, and people nobody has talked to for a while. If a customer's details look out of date, suggest the change in the CRM, where I can accept it. If there is nobody to follow up with, say so in one line.",
    ),
    days: "1",
    timeOfDay: "09:00",
  },
  {
    id: "friday-report",
    icon: CalendarCheckIcon,
    title: msg("Friday report"),
    description: msg("End the week with what got done and what is left."),
    prompt: msg(
      "Write my report for this week, short enough to read in a minute. Say what got done, what is still open, and what is stuck and why. Look at our chat, my customers and payments, and my email if you may read it. End with the three things that matter most next week. Use only what you can see, and don't make anything up.",
    ),
    days: "5",
    timeOfDay: "15:00",
  },
];
