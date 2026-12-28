import { useGT } from "gt-react";
import { lazy, Suspense, useDeferredValue, useState } from "react";

import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { PROJECT_COLORS } from "./projectLooks";

const IconGrid = lazy(() => import("./IconGrid"));

export function CustomizeDialog(props: {
  title: string;
  color: string;
  icon: string;
  /** Left out where the name is not ours to change. */
  onName?: (name: string) => void;
  onPick: (look: { color?: string; icon?: string }) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const search = useDeferredValue(query);
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <DialogPopup className="flex h-[min(44rem,85vh)] max-w-2xl flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
          <DialogTitle>{props.title}</DialogTitle>
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={gt`Search icons`}
            placeholder={gt`Search icons`}
            className="h-9 w-full shrink-0 rounded-md border border-border bg-transparent px-3 text-sm outline-none focus:border-ring"
          />
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {PROJECT_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={color === props.color}
                onClick={() => props.onPick({ color })}
                className="size-5 cursor-pointer rounded-full border-2 border-transparent aria-pressed:border-foreground"
                style={{ background: color }}
              />
            ))}
            <input
              type="color"
              aria-label={gt`Any colour`}
              value={props.color}
              onChange={(event) => props.onPick({ color: event.target.value })}
              className="size-7 cursor-pointer bg-transparent"
            />
            {props.onName ? (
              <input
                aria-label={gt`Project name`}
                defaultValue={props.title}
                onBlur={(event) => {
                  const name = event.target.value.trim();
                  if (name && name !== props.title) props.onName?.(name);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                className="ml-auto h-7 w-44 rounded-md border border-border bg-transparent px-2 text-sm outline-none focus:border-ring"
              />
            ) : null}
            <button
              type="button"
              onClick={props.onReset}
              className="h-7 cursor-pointer rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              {gt`Reset`}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" style={{ color: props.color }}>
            <Suspense fallback={null}>
              <IconGrid
                query={search}
                picked={props.icon}
                onPick={(icon) => props.onPick({ icon })}
              />
            </Suspense>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
