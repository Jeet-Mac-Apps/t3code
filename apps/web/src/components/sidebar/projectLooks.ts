import {
  AppleIcon,
  AppWindowIcon,
  BoxIcon,
  BriefcaseIcon,
  ClapperboardIcon,
  Code2Icon,
  CpuIcon,
  Gamepad2Icon,
  GraduationCapIcon,
  BotIcon,
  TerminalIcon,
  UserIcon,
} from "lucide-react";

export const PROJECT_COLORS = {
  blue: "#5b9dff",
  sky: "#7dd3fc",
  teal: "#2dd4bf",
  green: "#4ade80",
  amber: "#fbbf24",
  orange: "#fb923c",
  rose: "#fb7185",
  violet: "#a78bfa",
} as const;

export const PROJECT_ICONS = {
  apps: AppWindowIcon,
  work: BriefcaseIcon,
  video: ClapperboardIcon,
  apple: AppleIcon,
  study: GraduationCapIcon,
  code: Code2Icon,
  bot: BotIcon,
  game: Gamepad2Icon,
  person: UserIcon,
  chip: CpuIcon,
  terminal: TerminalIcon,
  box: BoxIcon,
} as const;

export type ProjectColor = keyof typeof PROJECT_COLORS;
export type ProjectIcon = keyof typeof PROJECT_ICONS;

/** The first match wins, so the longer names come first. */
const DEFAULTS: ReadonlyArray<[RegExp, ProjectIcon, ProjectColor]> = [
  [/edit/i, "video", "orange"],
  [/tss/i, "work", "violet"],
  [/t3/i, "terminal", "blue"],
  [/mac/i, "apple", "sky"],
  [/app/i, "apps", "blue"],
  [/exam|study/i, "study", "amber"],
  [/claude/i, "bot", "orange"],
  [/gam/i, "game", "green"],
  [/personal/i, "person", "rose"],
  [/tech/i, "chip", "teal"],
  [/jee/i, "code", "teal"],
];

export function projectLook(name: string, picked?: { color?: string; icon?: string }) {
  const [, icon, color] = DEFAULTS.find(([pattern]) => pattern.test(name)) ?? [null, "box", "sky"];
  return {
    color: picked?.color && picked.color in PROJECT_COLORS ? (picked.color as ProjectColor) : color,
    icon: picked?.icon && picked.icon in PROJECT_ICONS ? (picked.icon as ProjectIcon) : icon,
  };
}
