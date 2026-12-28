import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { PieChartIcon } from "lucide-react";
import { createContext, use } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

/** The open thread's context window, for the meter beside the model picker. */
export const ComposerContextWindow = createContext<ContextWindowSnapshot | null>(null);

/** Compacts the open thread now; null while it cannot. */
export const ComposerCompact = createContext<(() => void) | null>(null);

const BLUE = "#5b9dff";
// Below this there is too little to summarize to be worth it.
const COMPACT_FROM_PERCENT = 50;
// Claude compacts this far short of the chosen window (see ClaudeAdapter on the server).
const COMPACT_RESERVE = 33_000;

const TRIGGER =
  "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** Only the ring is painted, so the composer's own glass shows behind the number. */
function Ring({ percent, color }: { percent: number; color: string }) {
  return (
    <span className="relative flex size-7 items-center justify-center text-3xs tabular-nums">
      <svg viewBox="0 0 28 28" className="absolute inset-0 -rotate-90" fill="none" aria-hidden>
        <circle cx="14" cy="14" r="12.5" stroke={`${BLUE}33`} strokeWidth="3" />
        <circle
          cx="14"
          cy="14"
          r="12.5"
          stroke={color}
          strokeWidth="3"
          pathLength="100"
          strokeDasharray={`${percent} 100`}
        />
      </svg>
      {percent}
    </span>
  );
}

/** A ring with the percent used; clicking it shows where the tokens are. */
export function ContextMeter() {
  const gt = useGT();
  const usage = use(ComposerContextWindow);
  const compact = use(ComposerCompact);
  const locale = useFormattingLocale();
  const [usedOnly, setUsedOnly] = useLocalStorage(
    "t3code:context-share-of-used",
    false,
    Schema.Boolean,
  );
  // A new chat has used nothing yet; the ring still sits there so the composer never shifts.
  if (!usage?.maxTokens) {
    return (
      <Popover>
        <PopoverTrigger
          openOnHover
          delay={100}
          render={<button type="button" aria-label={gt`Context 0% used`} className={TRIGGER} />}
        >
          <Ring percent={0} color={BLUE} />
        </PopoverTrigger>
        <PopoverPopup side="top" align="start">
          <p className="text-xs">{gt`Nothing used yet`}</p>
        </PopoverPopup>
      </Popover>
    );
  }
  const threshold = usage.autoCompactThreshold;
  // The chosen auto-compact window is the real limit, not the model's full context.
  const max = threshold ? Math.min(usage.maxTokens, threshold + COMPACT_RESERVE) : usage.maxTokens;
  const percent = Math.round(Math.max(0, Math.min(100, (usage.usedTokens / max) * 100)));
  const color = percent >= 90 ? "#ef4444" : percent >= 80 ? "#f97316" : BLUE;
  const cached = usage.cachedInputTokens ?? 0;
  const input = Math.max(0, (usage.inputTokens ?? 0) - cached);
  const output = usage.outputTokens ?? 0;
  const parts = [
    { label: gt`Cached`, tokens: cached, color: "#1e4fa3" },
    { label: gt`New input`, tokens: input, color: BLUE },
    { label: gt`Output`, tokens: output, color: "#a1e1ff" },
    // Whatever the provider does not itemise.
    { label: gt`Other`, tokens: usage.usedTokens - cached - input - output, color: "#64748b" },
  ].filter((part) => part.tokens > 0);
  // What the percentages are out of: the whole window, or only what is used.
  const whole = usedOnly ? Math.max(1, usage.usedTokens) : max;
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={100}
        render={
          <button type="button" aria-label={gt`Context ${{ percent }}% used`} className={TRIGGER} />
        }
      >
        <Ring percent={percent} color={color} />
      </PopoverTrigger>
      <PopoverPopup side="top" align="start">
        <div className="flex w-56 flex-col gap-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium text-sm">
              {formatContextWindowTokens(usage.usedTokens, locale)} /{" "}
              {formatContextWindowTokens(max, locale)}
            </p>
            <Button
              size="icon-micro"
              variant="ghost-muted"
              aria-pressed={usedOnly}
              aria-label={gt`Percentages of used tokens only`}
              title={usedOnly ? gt`Share of used tokens` : gt`Share of the whole window`}
              onClick={() => setUsedOnly((value) => !value)}
            >
              <PieChartIcon className={usedOnly ? "text-primary" : undefined} />
            </Button>
          </div>
          <span className="flex h-2 overflow-hidden rounded-full bg-foreground/15">
            {parts.map((part) => (
              <span
                key={part.label}
                style={{ width: `${(part.tokens / whole) * 100}%`, backgroundColor: part.color }}
              />
            ))}
          </span>
          {[
            ...parts,
            ...(usedOnly
              ? []
              : [
                  {
                    label: gt`Free`,
                    tokens: Math.max(0, max - usage.usedTokens),
                    color: "#5b9dff33",
                  },
                ]),
          ].map((part) => (
            <p key={part.label} className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ backgroundColor: part.color }} />
              <span className="flex-1 text-muted-foreground">{part.label}</span>
              <span className="tabular-nums">{formatContextWindowTokens(part.tokens, locale)}</span>
              <span className="w-8 text-end text-muted-foreground tabular-nums">
                {Math.round((part.tokens / whole) * 100)}%
              </span>
            </p>
          ))}
          {threshold ? (
            <p className="text-muted-foreground">
              {gt`Compacts at ${{ tokens: formatContextWindowTokens(threshold, locale) }}`}
            </p>
          ) : null}
          {compact && percent >= COMPACT_FROM_PERCENT ? (
            <Button size="sm" variant="outline" onClick={compact}>
              {gt`Compact now`}
            </Button>
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
