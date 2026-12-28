import { useEffect, useRef } from "react";

// A hairline of blue brighter than white along the foot of an HDR screen, so the scene's glow
// also lands on the keyboard. Drawn once per size: it costs nothing while it sits there.
const SHADER = `
@vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1) & 2), f32(i & 2)) * 2.0 - 1.0, 0.0, 1.0);
}
@group(0) @binding(0) var<uniform> size: vec2f;
@fragment fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let up = 1.0 - at.y / size.y;
  let across = (at.x / size.x - 0.5) / 0.3;
  let light = (1.0 - up) * (1.0 - up) * exp(-across * across);
  return vec4f(vec3f(0.3, 1.2, 3.0) * light, light);
}`;

export function HdrFoot() {
  const ref = useRef<HTMLCanvasElement>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- draws the canvas once the graphics device arrives
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !navigator.gpu || !window.matchMedia("(dynamic-range: high)").matches) return;
    let device: GPUDevice | undefined;
    let closed = false;
    void (async () => {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "low-power" });
      device = await adapter?.requestDevice();
      const context = canvas.getContext("webgpu");
      if (!device || !context || closed) return device?.destroy();
      const format = "rgba16float";
      context.configure({
        device,
        format,
        alphaMode: "premultiplied",
        toneMapping: { mode: "extended" },
      });
      const module = device.createShaderModule({ code: SHADER });
      const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module },
        fragment: { module, targets: [{ format }] },
      });
      const size = device.createBuffer({
        size: 8,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: size } }],
      });
      canvas.width = 512;
      canvas.height = 16;
      device.queue.writeBuffer(size, 0, new Float32Array([canvas.width, canvas.height]));
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store" },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    })();
    return () => {
      closed = true;
      device?.destroy();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" data-hdr-foot="" />;
}
