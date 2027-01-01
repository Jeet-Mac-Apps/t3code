import { useGT } from "gt-react";
import { ArrowUpCircleIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { APP_VERSION } from "../../branding";
import { isNewerRelease, topChanges } from "../../lib/latestRelease";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

const RELEASE_URL = "https://api.github.com/repos/pingdotgg/t3code/releases/latest";

/** Shows at the top right while there is a newer upstream release or a newer build of yours. */
export function UpdateButton() {
  const gt = useGT();
  const [release, setRelease] = useState<{ version: string; changes: string[] } | null>(null);
  const [built, setBuilt] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the updater script whether a newer local build is waiting
  useEffect(() => {
    const check = () => void window.desktopBridge?.openExternal("t3-update://check").then(setBuilt);
    // No timer: a new installer in release/ sends the event (see ElectronShell).
    const events = ["focus", "t3-build-ready"] as const;
    check();
    for (const event of events) window.addEventListener(event, check);
    return () => {
      for (const event of events) window.removeEventListener(event, check);
    };
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks GitHub for the newest release, now and every six hours
  useEffect(() => {
    if (!window.desktopBridge) return;
    const check = () =>
      void fetch(RELEASE_URL)
        .then((response) => (response.ok ? response.json() : null))
        .then((body: { tag_name?: string; body?: string } | null) => {
          const version = body?.tag_name?.replace(/^v/, "");
          if (!version) return;
          setRelease(
            isNewerRelease(version, APP_VERSION)
              ? { version, changes: topChanges(body?.body ?? "") }
              : null,
          );
        })
        .catch(() => undefined); // offline: try again at the next tick
    check();
    const timer = setInterval(check, 6 * 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  if (!release && !built) return null;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="secondary"
            size="icon-xs"
            className="[-webkit-app-region:no-drag]"
            aria-label={gt`Update available`}
          />
        }
      >
        <ArrowUpCircleIcon />
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end">
        <div className="flex w-80 flex-col gap-2 text-xs">
          {release ? (
            <>
              <p className="font-medium text-sm">
                {gt`Version ${{ version: release.version }} is available`}
              </p>
              <p className="text-muted-foreground">{gt`You have ${{ current: APP_VERSION }}`}</p>
              <ul className="flex list-disc flex-col gap-1 ps-4">
                {release.changes.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="font-medium text-sm">{gt`Your new changes are ready to install`}</p>
          )}
          <Button
            size="sm"
            onClick={() => void window.desktopBridge?.openExternal("t3-update://run")}
          >
            {gt`Update now`}
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
