import { useGT } from "gt-react";
import { LoaderCircleIcon, MicIcon, SquareIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

type Status = { phase: string; bands?: ReadonlyArray<number> | undefined };

const IDLE: Status = { phase: "idle" };
const BARS = ["a", "b", "c", "d", "e", "f"] as const;

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Dictates through Scribe, which types into the focused field, and shows what it is doing. */
export function ScribeMicButton({ onStart }: { onStart: () => void }) {
  const gt = useGT();
  const [status, setStatus] = useState(IDLE);
  const [seconds, setSeconds] = useState(0);
  const listening = status.phase === "listening";
  const writing = status.phase === "processing";
  const failed = status.phase === "unavailable" || status.phase.startsWith("failed");
  const send = (command: "toggle" | "cancel" | "status") =>
    void window.desktopBridge?.scribe?.(command).then(setStatus);

  // Fast while Scribe works, so the bars follow the voice. Otherwise only on return to the window.
  const every = listening ? 100 : writing ? 300 : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows Scribe, which can be stopped from its own hotkey
  useEffect(() => {
    const read = () => void window.desktopBridge?.scribe?.("status").then(setStatus);
    window.addEventListener("focus", read);
    const timer = every === null ? undefined : setInterval(read, every);
    return () => {
      window.removeEventListener("focus", read);
      clearInterval(timer);
    };
  }, [every]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- counts the seconds of one recording
  useEffect(() => {
    if (!listening) return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => {
      clearInterval(timer);
      setSeconds(0);
    };
  }, [listening]);

  const toggle = () => {
    if (!listening) onStart();
    send("toggle");
  };
  // Clicks must not take focus, or Scribe would have nowhere to type.
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

  if (listening) {
    return (
      <div className="flex items-center gap-1.5 rounded-full bg-primary/12 py-0.5 ps-0.5 pe-1">
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-sm"
          aria-label={gt`Cancel dictation`}
          onMouseDown={keepFocus}
          onClick={() => send("cancel")}
        >
          <XIcon />
        </Button>
        <span aria-hidden className="flex h-5 items-center gap-0.5">
          {BARS.map((bar, index) => (
            <span
              key={bar}
              // An older Scribe reports no levels; the bars then stay still.
              className={`w-0.75 rounded-full bg-primary transition-[height] duration-100 ${status.bands ? "" : "h-2"}`}
              style={
                status.bands
                  ? { height: `${4 + Math.min(1, status.bands[index] ?? 0) * 16}px` }
                  : undefined
              }
            />
          ))}
        </span>
        <span className="w-9 text-center text-muted-foreground text-xs tabular-nums">
          {clock(seconds)}
        </span>
        <Button
          type="button"
          size="icon-sm"
          aria-label={gt`Stop dictation`}
          onMouseDown={keepFocus}
          onClick={toggle}
        >
          <SquareIcon className="fill-current" />
        </Button>
      </div>
    );
  }

  const label = writing
    ? gt`Writing…`
    : status.phase === "unavailable"
      ? gt`Open Scribe to dictate`
      : failed
        ? gt`Scribe could not write that. Try again.`
        : gt`Dictate with Scribe`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-sm"
            aria-label={label}
            aria-busy={writing}
            onMouseDown={keepFocus}
            onClick={toggle}
          />
        }
      >
        {writing ? (
          <LoaderCircleIcon className="animate-spin text-primary" />
        ) : (
          <MicIcon className={failed ? "text-destructive" : undefined} />
        )}
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}
