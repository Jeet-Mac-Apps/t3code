export const PROJECT_COLORS = [
  "#5b9dff",
  "#7dd3fc",
  "#22d3ee",
  "#2dd4bf",
  "#4ade80",
  "#a3e635",
  "#facc15",
  "#fbbf24",
  "#fb923c",
  "#f87171",
  "#fb7185",
  "#f472b6",
  "#e879f9",
  "#a78bfa",
  "#818cf8",
  "#cbd5e1",
] as const;

/** Looks saved before any colour or icon could be picked used these short names. */
const OLD_COLORS: Record<string, string> = {
  blue: "#5b9dff",
  sky: "#7dd3fc",
  teal: "#2dd4bf",
  green: "#4ade80",
  amber: "#fbbf24",
  orange: "#fb923c",
  rose: "#fb7185",
  violet: "#a78bfa",
};
const OLD_ICONS: Record<string, string> = {
  apps: "app-window",
  work: "briefcase",
  video: "clapperboard",
  study: "graduation-cap",
  code: "code-xml",
  game: "gamepad-2",
  person: "user",
  chip: "cpu",
};

/** The first match wins, so the longer names come first. */
const DEFAULTS: ReadonlyArray<[RegExp, string, string]> = [
  [/edit/i, "clapperboard", "#fb923c"],
  [/tss/i, "briefcase", "#a78bfa"],
  [/t3/i, "terminal", "#5b9dff"],
  [/mac/i, "apple", "#7dd3fc"],
  [/app/i, "app-window", "#5b9dff"],
  [/exam|study/i, "graduation-cap", "#fbbf24"],
  [/claude/i, "bot", "#fb923c"],
  [/gam/i, "gamepad-2", "#4ade80"],
  [/personal/i, "user", "#fb7185"],
  [/tech/i, "cpu", "#2dd4bf"],
  [/jee/i, "code-xml", "#2dd4bf"],
];

export function projectLook(name: string, picked?: { color?: string; icon?: string }) {
  const [, icon, color] = DEFAULTS.find(([pattern]) => pattern.test(name)) ?? [
    null,
    "box",
    "#7dd3fc",
  ];
  return {
    color: picked?.color ? (OLD_COLORS[picked.color] ?? picked.color) : color,
    icon: picked?.icon ? (OLD_ICONS[picked.icon] ?? picked.icon) : icon,
  };
}
