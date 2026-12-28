import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { fakeTimers, render } from "../../test/render";
import { observeResize } from "~/lib/observeResize";
import { DriftScene } from "./DriftScene";

const move = () => window.dispatchEvent(new PointerEvent("pointermove"));

/** Shows the scene as a theme would, at this frame rate and with a one second rest. */
async function renderScene(rate: number) {
  const root = document.documentElement;
  root.dataset.perfScene = String(rate);
  root.dataset.perfIdle = "1";
  const theme = document.head.appendChild(document.createElement("style"));
  theme.textContent = "[data-drift-scene] { display: block !important; }";
  const screen = await render(<DriftScene />);
  const canvas = document.querySelector<HTMLCanvasElement>("canvas[data-drift-scene]")!;
  await vi.waitFor(() => {
    expect(canvas.width).toBe(canvas.clientWidth);
    expect(canvas.width).toBeGreaterThan(0);
  });
  return {
    canvas,
    theme,
    async [Symbol.asyncDispose]() {
      await screen[Symbol.asyncDispose]();
      theme.remove();
      delete root.dataset.perfScene;
      delete root.dataset.perfIdle;
    },
  };
}

describe("DriftScene", () => {
  it("moves while used, then sets no timer until the next input", async () => {
    using _focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    using draws = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");
    using _timers = fakeTimers();
    await using _scene = await renderScene(10);

    draws.mockClear();
    move();
    vi.advanceTimersByTime(900);
    expect(draws.mock.calls.length).toBeGreaterThan(5);

    vi.advanceTimersByTime(1000);
    draws.mockClear();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(draws).not.toHaveBeenCalled();

    move();
    vi.advanceTimersByTime(500);
    expect(draws.mock.calls.length).toBeGreaterThan(2);
  });

  it("stays still in an unfocused window", async () => {
    using _focus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    using draws = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");
    using _timers = fakeTimers();
    await using _scene = await renderScene(10);
    draws.mockClear();
    move();
    vi.advanceTimersByTime(900);
    expect(draws).not.toHaveBeenCalled();
  });

  it("redraws while resting when resized or shown again", async () => {
    using draws = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");
    await using scene = await renderScene(0);
    scene.canvas.style.width = "321px";
    await vi.waitFor(() => expect(scene.canvas.width).toBe(321));

    await new Promise<void>((resolve) => {
      const stop = observeResize(scene.canvas, () => {
        if (scene.canvas.clientWidth > 0) return;
        stop();
        resolve();
      });
      scene.theme.disabled = true;
    });
    scene.theme.disabled = false;
    draws.mockClear();
    await vi.waitFor(() => expect(draws).toHaveBeenCalled());
  });

  it("draws again after the graphics context comes back", async () => {
    await using scene = await renderScene(0);
    const gl = scene.canvas.getContext("webgl2")!;
    const extension = gl.getExtension("WEBGL_lose_context")!;
    extension.loseContext();
    using draws = vi.spyOn(gl, "drawArrays");
    // Restoring is refused until the loss has been reported.
    await vi.waitFor(() => {
      if (gl.isContextLost()) extension.restoreContext();
      expect(draws).toHaveBeenCalled();
    });
    const program: WebGLProgram = gl.getParameter(gl.CURRENT_PROGRAM);
    expect(gl.getProgramParameter(program, gl.LINK_STATUS)).toBe(true);
  });
});
