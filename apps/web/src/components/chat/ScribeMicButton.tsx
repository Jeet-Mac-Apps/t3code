import { useGT } from "gt-react";
import { MicIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../ui/button";

/** Dictates through Scribe, which types into the focused field, and shows while it listens. */
export function ScribeMicButton({ onStart }: { onStart: () => void }) {
  const gt = useGT();
  const [listening, setListening] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows Scribe, which can be stopped from its own hotkey
  useEffect(() => {
    const read = () =>
      void window.desktopBridge?.openExternal("scribe://status").then(setListening);
    window.addEventListener("focus", read);
    const timer = listening ? setInterval(read, 700) : undefined;
    return () => {
      window.removeEventListener("focus", read);
      clearInterval(timer);
    };
  }, [listening]);
  return (
    <Button
      type="button"
      variant={listening ? "default" : "ghost-muted"}
      size="icon-sm"
      aria-pressed={listening}
      aria-label={listening ? gt`Stop dictation` : gt`Dictate with Scribe`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        if (!listening) onStart();
        void window.desktopBridge?.openExternal("scribe://toggle").then(setListening);
      }}
    >
      <MicIcon className={listening ? "animate-pulse" : undefined} />
    </Button>
  );
}
