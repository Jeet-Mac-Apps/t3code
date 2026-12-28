import { useGT } from "gt-react";

import AnyGlyph, { ICON_NAMES } from "./allIcons";

// Rows off screen are neither laid out nor painted.
const CHUNK = 120;

export default function IconGrid(props: {
  query: string;
  picked: string;
  onPick: (name: string) => void;
}) {
  const gt = useGT();
  const words = props.query.toLowerCase().split(/\s+/).filter(Boolean);
  const names = ICON_NAMES.filter((name) => words.every((word) => name.includes(word)));
  if (names.length === 0) {
    return <p className="p-2 text-sm text-muted-foreground">{gt`No icons found`}</p>;
  }
  return Array.from({ length: Math.ceil(names.length / CHUNK) }, (_, index) => (
    <div
      key={index}
      className="grid grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] [contain-intrinsic-size:auto_18rem] [content-visibility:auto]"
    >
      {names.slice(index * CHUNK, (index + 1) * CHUNK).map((name) => (
        <button
          key={name}
          type="button"
          aria-label={name}
          aria-pressed={name === props.picked}
          onClick={() => props.onPick(name)}
          className="flex h-9 cursor-pointer items-center justify-center rounded-md hover:bg-accent aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-current aria-pressed:ring-inset"
        >
          <AnyGlyph name={name} aria-hidden className="size-4.5" />
        </button>
      ))}
    </div>
  ));
}
