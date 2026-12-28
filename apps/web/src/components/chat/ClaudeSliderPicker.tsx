import {
  selectableProviderOptionChoices,
  isReasoningControl,
} from "@t3tools/client-runtime/model-traits";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";

import { useGT } from "gt-react";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";
import { ComposerPickerFooter } from "./ComposerModelEffort";
import type { RuntimeModeOption } from "./ComposerFooterControls";
import { SpringSlider } from "./SpringSlider";
import { type TraitsSelectionInput, useTraitsSelection } from "./TraitsPicker";

const WHITE = "#f4f4f5";
const GREEN = "#22c55e";
const RED = "#ef4444";
const ORANGE = "#f97316";
const YELLOW = "#eab308";
const DEEP_ORANGE = "#c2410c";

const FAMILIES = ["haiku", "sonnet", "opus"] as const;
type Family = (typeof FAMILIES)[number];

const FAMILY_COLORS: Record<Family, string> = { haiku: GREEN, sonnet: YELLOW, opus: RED };
const EFFORT_COLORS: Readonly<Record<string, string>> = {
  low: GREEN,
  medium: YELLOW,
  high: ORANGE,
  xhigh: DEEP_ORANGE,
  max: RED,
};
const LEVEL_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
};

function parseModel(slug: string) {
  const match = /claude-(haiku|sonnet|opus)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(slug);
  if (!match) return null;
  return {
    family: match[1] as Family,
    version: Number(match[2]) * 100 + Number(match[3] ?? 0),
  };
}

/** The newest model of each family among the ones this provider lists. */
export function latestClaudeModels(models: ReadonlyArray<{ readonly slug: string }>) {
  const latest = new Map<Family, { slug: string; version: number }>();
  for (const { slug } of models) {
    const parsed = parseModel(slug);
    if (parsed && parsed.version > (latest.get(parsed.family)?.version ?? -1)) {
      latest.set(parsed.family, { slug, version: parsed.version });
    }
  }
  return FAMILIES.flatMap((family) => {
    const found = latest.get(family);
    return found ? [{ family, ...found }] : [];
  });
}

const familyName = (family: Family) => family[0]!.toUpperCase() + family.slice(1);

function ThinkingSlider(props: { traits: TraitsSelectionInput; family: Family }) {
  const gt = useGT();
  const traits = useTraitsSelection(props.traits);
  const descriptor = traits.selectDescriptors.find(isReasoningControl);
  if (!descriptor) return null;
  const stops = selectableProviderOptionChoices(descriptor).flatMap((option) => {
    const color = EFFORT_COLORS[option.id];
    // Max and Ultracode are deliberately not offered.
    return color && option.id !== "max"
      ? [{ id: option.id, label: LEVEL_LABELS[option.id] ?? option.label, color }]
      : [];
  });
  if (stops.length === 0) return null;
  return (
    <SpringSlider
      // A new model has its own stops, so the thumb starts fresh.
      key={props.family}
      label={gt`Thinking`}
      stops={stops}
      value={traits.selectValue(descriptor)}
      disabled={traits.ultrathinkInBodyText}
      onChange={(value) => traits.changeSelect(descriptor, value)}
    />
  );
}

function Dot(props: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: props.color }}
    />
  );
}

function EffortDot(props: { traits: TraitsSelectionInput }) {
  const traits = useTraitsSelection(props.traits);
  const descriptor = traits.selectDescriptors.find(isReasoningControl);
  const value = descriptor ? traits.selectValue(descriptor) : undefined;
  const color = value ? EFFORT_COLORS[value] : undefined;
  return color ? <Dot color={color} /> : null;
}

export function ClaudeSliderPicker(props: {
  readonly instanceId: ProviderInstanceId;
  readonly model: string;
  readonly models: ReadonlyArray<{ readonly slug: string }>;
  readonly traits: TraitsSelectionInput | null;
  readonly size: ComposerControlSize;
  readonly disabled: boolean;
  readonly open: boolean;
  readonly shortcuts: string;
  readonly runtimeMode: RuntimeMode;
  readonly runtimeModeOptions: ReadonlyArray<RuntimeModeOption>;
  readonly onOpenChange: (open: boolean) => void;
  readonly onModelChange: (instanceId: ProviderInstanceId, model: string) => void;
  readonly onRuntimeModeChange: (mode: RuntimeMode) => void;
}) {
  const gt = useGT();
  const menuProps = useComposerMenuProps();
  const models = latestClaudeModels(props.models);
  const current = parseModel(props.model);
  const family: Family = current?.family ?? "sonnet";
  const name = current ? familyName(family) : props.model;

  return (
    <Popover open={props.open && !props.disabled} onOpenChange={props.onOpenChange}>
      <PopoverTrigger
        openOnHover
        delay={100}
        render={
          <ComposerControl
            size={props.size}
            disabled={props.disabled}
            aria-label={gt`Model and thinking: ${{ name }}`}
            data-chat-provider-model-picker="true"
            data-composer-shortcut={props.shortcuts}
          />
        }
      >
        <span className="flex items-center gap-1">
          <Dot color={FAMILY_COLORS[family]} />
          {props.traits ? <EffortDot traits={props.traits} /> : null}
        </span>
        <span className="sr-only">{name}</span>
      </PopoverTrigger>
      <PopoverPopup
        {...menuProps}
        aria-label={gt`Model and thinking`}
        side="top"
        align="start"
        padding="none"
      >
        <div className="w-72">
          <div className="flex flex-col gap-4 p-4">
            <SpringSlider
              label={gt`Model`}
              stops={models.map((model) => ({
                id: model.slug,
                label: familyName(model.family),
                color: WHITE,
              }))}
              value={models.find((model) => model.family === family)?.slug ?? props.model}
              onChange={(slug) => props.onModelChange(props.instanceId, slug)}
            />
            {props.traits ? <ThinkingSlider traits={props.traits} family={family} /> : null}
          </div>
          <ComposerPickerFooter
            traits={null}
            runtimeMode={props.runtimeMode}
            runtimeModeOptions={props.runtimeModeOptions}
            onRuntimeModeChange={props.onRuntimeModeChange}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}
