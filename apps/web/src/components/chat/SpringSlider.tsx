import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

export interface SliderStop {
  readonly id: string;
  readonly label: string;
  readonly color: string;
}

// Slightly under-damped (ratio ~0.74): one small overshoot, then rest.
const STIFFNESS = 520;
const DAMPING = 34;
/** Seconds of the release speed that decide which stop a flick lands on. */
const FLICK_PROJECTION = 0.09;
const THUMB_PX = 22;

/**
 * A discrete slider. The thumb tracks the pointer 1:1 while held, rubber-bands past the ends,
 * and on release springs to a stop, carrying the pointer's velocity.
 */
export function SpringSlider(props: {
  readonly label: string;
  readonly stops: ReadonlyArray<SliderStop>;
  readonly value: string;
  readonly disabled?: boolean;
  readonly onChange: (id: string) => void;
}) {
  const last = Math.max(props.stops.length - 1, 1);
  const index = Math.max(
    props.stops.findIndex((stop) => stop.id === props.value),
    0,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const motion = useRef({ x: index / last, v: 0, frame: 0, at: 0 });
  const drag = useRef<{ pointerId: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const shown = props.stops[hover ?? index];

  const paint = () => rootRef.current?.style.setProperty("--p", String(motion.current.x));
  const stopSpring = () => cancelAnimationFrame(motion.current.frame);
  const springTo = (target: number) => {
    const state = motion.current;
    stopSpring();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      state.x = target;
      state.v = 0;
      paint();
      return;
    }
    let previous = performance.now();
    const step = (now: number) => {
      let remaining = Math.min((now - previous) / 1000, 0.064);
      previous = now;
      while (remaining > 0) {
        const dt = Math.min(remaining, 1 / 240);
        state.v += (-STIFFNESS * (state.x - target) - DAMPING * state.v) * dt;
        state.x += state.v * dt;
        remaining -= dt;
      }
      if (Math.abs(state.x - target) < 0.0005 && Math.abs(state.v) < 0.005) {
        state.x = target;
        state.v = 0;
        paint();
        return;
      }
      paint();
      state.frame = requestAnimationFrame(step);
    };
    state.frame = requestAnimationFrame(step);
  };

  const followValue = useEffectEvent((target: number) => {
    if (!drag.current) springTo(target);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the thumb animation when the value changes from outside, such as a shortcut or a new model
  useEffect(() => {
    followValue(index / last);
    const state = motion.current;
    return () => cancelAnimationFrame(state.frame);
  }, [index, last]);

  const fractionAt = (clientX: number) => {
    const rect = rootRef.current!.getBoundingClientRect();
    const raw = (clientX - rect.left - THUMB_PX / 2) / (rect.width - THUMB_PX);
    if (raw < 0) return raw / (1 - raw * 8);
    if (raw > 1) return 1 + (raw - 1) / (1 + (raw - 1) * 8);
    return raw;
  };
  const nearest = (x: number) => Math.min(last, Math.max(0, Math.round(x * last)));
  const select = (next: number) => {
    const stop = props.stops[next];
    if (stop && stop.id !== props.value) props.onChange(stop.id);
  };
  const follow = (clientX: number) => {
    const state = motion.current;
    const now = performance.now();
    const x = fractionAt(clientX);
    const dt = (now - state.at) / 1000;
    if (dt > 0) state.v = 0.7 * ((x - state.x) / Math.max(dt, 1 / 240)) + 0.3 * state.v;
    state.x = x;
    state.at = now;
    paint();
    setHover(nearest(x));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (props.disabled || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    stopSpring();
    drag.current = { pointerId: event.pointerId };
    motion.current.v = 0;
    motion.current.at = performance.now();
    follow(event.clientX);
    motion.current.v = 0;
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    const state = motion.current;
    // A pointer that rested before lifting is not a flick.
    if (performance.now() - state.at > 60) state.v = 0;
    state.v = Math.max(-8, Math.min(8, state.v));
    const next = nearest(state.x + state.v * FLICK_PROJECTION);
    setHover(null);
    springTo(next / last);
    select(next);
  };
  const onPointerCancel = () => {
    drag.current = null;
    setHover(null);
    springTo(index / last);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (props.disabled) return;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    select(Math.min(last, Math.max(0, next)));
  };

  return (
    <div className={props.disabled ? "opacity-40" : undefined}>
      <div className="flex items-baseline justify-between pb-2 text-xs">
        <span className="text-muted-foreground">{props.label}</span>
        <span className="font-medium text-foreground">{shown?.label}</span>
      </div>
      <div
        ref={rootRef}
        role="slider"
        tabIndex={props.disabled ? -1 : 0}
        aria-label={props.label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={shown?.label}
        aria-disabled={props.disabled}
        className="group relative h-7 cursor-pointer touch-none select-none outline-none aria-disabled:cursor-default"
        onPointerDown={onPointerDown}
        onPointerMove={(event) => {
          if (drag.current?.pointerId === event.pointerId) follow(event.clientX);
        }}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
      >
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-foreground/10" />
        <div
          className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full transition-colors duration-200"
          style={{
            width: `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * clamp(0, var(--p, 0), 1))`,
            backgroundColor: shown?.color,
          }}
        />
        {props.stops.map((stop, at) => (
          <span
            key={stop.id}
            aria-hidden
            className="absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/35"
            style={{
              left: `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * ${at / last})`,
            }}
          />
        ))}
        <span
          aria-hidden
          className="absolute top-1/2 rounded-full shadow-md ring-black/40 transition-[background-color,scale] duration-200 group-focus-visible:outline-2 group-focus-visible:-outline-offset-2 group-focus-visible:ring-inset group-focus-visible:outline-foreground group-active:scale-115"
          style={{
            width: THUMB_PX,
            height: THUMB_PX,
            translate: "0 -50%",
            left: `calc((100% - ${THUMB_PX}px) * var(--p, 0))`,
            backgroundColor: shown?.color,
          }}
        />
      </div>
      <div className="relative h-4 text-2xs text-muted-foreground" aria-hidden>
        {props.stops.map((stop, at) => (
          <span
            key={stop.id}
            className="absolute top-0.5 whitespace-nowrap data-on:text-foreground"
            data-on={at === (hover ?? index) || undefined}
            style={{
              left: `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * ${at / last})`,
              translate: at === 0 ? "-11px" : at === last ? "calc(-100% + 11px)" : "-50%",
            }}
          >
            {stop.label}
          </span>
        ))}
      </div>
    </div>
  );
}
