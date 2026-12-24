import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import {
  BookIcon,
  BoxIcon,
  BriefcaseIcon,
  CodeIcon,
  FlaskConicalIcon,
  FolderIcon,
  GlobeIcon,
  HeartIcon,
  type LucideIcon,
  MusicIcon,
  RocketIcon,
  StarIcon,
  ZapIcon,
} from "lucide-react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

const ICONS: Readonly<Record<string, LucideIcon>> = {
  folder: FolderIcon,
  code: CodeIcon,
  rocket: RocketIcon,
  box: BoxIcon,
  globe: GlobeIcon,
  zap: ZapIcon,
  star: StarIcon,
  heart: HeartIcon,
  book: BookIcon,
  briefcase: BriefcaseIcon,
  flask: FlaskConicalIcon,
  music: MusicIcon,
};
const COLORS = [
  "#5b9dff",
  "#22c55e",
  "#eab308",
  "#f97316",
  "#ef4444",
  "#ec4899",
  "#a855f7",
  "#14b8a6",
];

const Looks = Schema.Record(
  Schema.String,
  Schema.Struct({ color: Schema.String, icon: Schema.String }),
);
const NO_LOOKS: typeof Looks.Type = {};

/** A folder's colour before one is chosen: fixed by its key, so it never moves around. */
function defaultColor(projectKey: string) {
  let hash = 0;
  for (const char of projectKey) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length]!;
}

/** The folder's coloured icon; clicking it picks another colour or icon. */
export function ProjectLook(props: { projectKey: string; name: string }) {
  const gt = useGT();
  const [looks, setLooks] = useLocalStorage("t3code:sidebar-project-looks", NO_LOOKS, Looks);
  const look = looks[props.projectKey] ?? {
    color: defaultColor(props.projectKey),
    icon: "folder",
  };
  const Icon = ICONS[look.icon] ?? FolderIcon;
  const choose = (patch: Partial<typeof look>) =>
    setLooks((all) => ({ ...all, [props.projectKey]: { ...look, ...patch } }));
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={gt`Colour and icon for ${{ project: props.name }}`}
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
        }
      >
        <Icon aria-hidden className="size-4.5" style={{ color: look.color }} />
      </PopoverTrigger>
      <PopoverPopup side="right" align="start">
        <div className="flex w-56 flex-col gap-3">
          <div className="grid grid-cols-8 gap-1.5">
            {COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={color === look.color}
                onClick={() => choose({ color })}
                className="size-5 cursor-pointer rounded-full ring-foreground aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-background"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
          <div className="grid grid-cols-6 gap-1">
            {Object.entries(ICONS).map(([id, Choice]) => (
              <button
                key={id}
                type="button"
                aria-label={id}
                aria-pressed={id === look.icon}
                onClick={() => choose({ icon: id })}
                className={cn(
                  "flex size-8 cursor-pointer items-center justify-center rounded-md hover:bg-accent aria-pressed:bg-accent",
                )}
              >
                <Choice aria-hidden className="size-4" style={{ color: look.color }} />
              </button>
            ))}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
