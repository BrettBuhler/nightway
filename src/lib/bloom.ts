// Glow around bright lights: shrink the picture in steps, then add the steps back up.
import * as T from 'three';

/** Bright colours at half the memory of the usual format, so the chip moves half as much. */
export const slim = { format: T.RGBFormat, type: T.UnsignedInt101111Type } as const;

export const createBloom = (scene: T.Texture) => {
  const STEPS = 5, mips = Array.from({ length: STEPS }, () => new T.WebGLRenderTarget(4, 4, { ...slim, depthBuffer: false }));
  const pass = (fragmentShader: string, add = false) => new T.ShaderMaterial({ uniforms: { t: { value: null }, px: { value: new T.Vector2() } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 v; uniform sampler2D t; uniform vec2 px; ${fragmentShader}`, depthTest: false, depthWrite: false, transparent: add, blending: add ? T.AdditiveBlending : T.NoBlending });
  // The first step keeps only bright light, and evens out single hot pixels so they don't flash.
  const pick = pass('void main() { vec3 s = vec3(0.0); float w = 0.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0); vec3 c = min(texture2D(t, v + o * px).rgb, 24.0); float l = max(c.r, max(c.g, c.b)), k = 1.0 / (1.0 + l); c *= smoothstep(0.7, 1.7, l); s += c * k; w += k; } gl_FragColor = vec4(s / w, 1.0); }');
  const down = pass('void main() { vec3 c = texture2D(t, v).rgb * 4.0; for (int i = 0; i < 4; i++) c += texture2D(t, v + vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0) * px).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }');
  const up = pass('void main() { vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 d = vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0); c += texture2D(t, v + d * px * 0.5).rgb * 2.0 + texture2D(t, v + (i < 2 ? vec2(d.x, 0.0) : vec2(0.0, d.x)) * px).rgb; } gl_FragColor = vec4(c / 12.0, 1.0); }', true);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), stage = new T.Scene(), eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; stage.add(quad);
  const run = (r: T.WebGLRenderer, m: T.ShaderMaterial, from: T.Texture, w: number, h: number, to: T.WebGLRenderTarget) => { m.uniforms.t.value = from; m.uniforms.px.value.set(1 / w, 1 / h); quad.material = m; r.setRenderTarget(to); r.render(stage, eye); };
  let w = 4, h = 4;
  return {
    texture: mips[0].texture,
    setSize: (a: number, b: number) => { w = a; h = b; mips.forEach((m, i) => m.setSize(Math.max(2, a >> (i + 2)), Math.max(2, b >> (i + 2)))); },
    render: (r: T.WebGLRenderer) => {
      const clear = r.autoClear; r.autoClear = false; run(r, pick, scene, w, h, mips[0]);
      for (let i = 1; i < STEPS; i++) run(r, down, mips[i - 1].texture, mips[i - 1].width, mips[i - 1].height, mips[i]);
      for (let i = STEPS - 1; i > 0; i--) run(r, up, mips[i].texture, mips[i].width, mips[i].height, mips[i - 1]);
      r.autoClear = clear;
    },
  };
};
