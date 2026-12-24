import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { useGT } from "gt-react";
import { createContext, use } from "react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

/** The open thread's context window, for the meter beside the model picker. */
export const ComposerContextWindow = createContext<ContextWindowSnapshot | null>(null);

const BLUE = "#5b9dff";

/** A ring with the percent used; clicking it shows where the tokens are. */
export function ContextMeter() {
  const gt = useGT();
  const usage = use(ComposerContextWindow);
  const locale = useFormattingLocale();
  const max = usage?.maxTokens;
  if (!usage || !max || usage.usedPercentage === null) return null;
  const percent = Math.round(Math.max(0, Math.min(100, usage.usedPercentage)));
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
  const threshold = usage.autoCompactThreshold;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={gt`Context ${{ percent }}% used`}
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
        }
      >
        {/* Only the ring is painted, so the composer's own glass shows behind the number. */}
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
      </PopoverTrigger>
      <PopoverPopup side="top" align="start">
        <div className="flex w-56 flex-col gap-2 text-xs">
          <p className="font-medium text-sm">
            {formatContextWindowTokens(usage.usedTokens, locale)} /{" "}
            {formatContextWindowTokens(max, locale)}
          </p>
          <span className="flex h-2 overflow-hidden rounded-full bg-foreground/15">
            {parts.map((part) => (
              <span
                key={part.label}
                style={{ width: `${(part.tokens / max) * 100}%`, backgroundColor: part.color }}
              />
            ))}
          </span>
          {[
            ...parts,
            { label: gt`Free`, tokens: Math.max(0, max - usage.usedTokens), color: "#5b9dff33" },
          ].map((part) => (
            <p key={part.label} className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ backgroundColor: part.color }} />
              <span className="flex-1 text-muted-foreground">{part.label}</span>
              <span className="tabular-nums">{formatContextWindowTokens(part.tokens, locale)}</span>
            </p>
          ))}
          {threshold ? (
            <p className="text-muted-foreground">
              {gt`Compacts at ${{ tokens: formatContextWindowTokens(threshold, locale) }}`}
            </p>
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
