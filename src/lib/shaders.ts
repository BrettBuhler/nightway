// Everything that stands up: buildings and trees. Height pushes points away from the
// middle of the screen, which is what a camera looking straight down would see.
export const solidVertex = `
in vec2 aPosition; in float aHeight; in vec3 aColor; in vec2 aGlow;
uniform vec2 uCam; uniform vec2 uView; uniform float uZoom;
out vec3 vColor; out float vHeight; out vec2 vGlow; out vec2 vWorld;
void main() {
  vec2 p = (aPosition - uCam) * (1.0 + aHeight) * uZoom;
  gl_Position = vec4(p.x / uView.x * 2.0, -p.y / uView.y * 2.0, 0.0, 1.0);
  vColor = aColor; vHeight = aHeight; vGlow = aGlow; vWorld = aPosition;
}`;

// aGlow.x: 0 = surface facing up, 1 = wall, 2 = window. aGlow.y: when a window goes dark.
export const solidFragment = `
in vec3 vColor; in float vHeight; in vec2 vGlow; in vec2 vWorld;
uniform vec3 uAmbient; uniform float uSun; uniform float uLamps; uniform float uWindows;
void main() {
  vec3 sun = vec3(1.0, 0.72, 0.5) * uSun;
  float street = exp(-vHeight * 13.0) * uLamps;
  vec3 light = uAmbient * (vGlow.x > 0.5 ? 0.62 : 0.86) + sun * (vGlow.x > 0.5 ? 0.12 : 0.42);
  if (vGlow.x > 0.5) light += vec3(1.0, 0.62, 0.28) * street * 0.62;
  vec3 c = vColor * light;
  if (vGlow.x > 1.5) c = vGlow.y < uWindows ? vColor : vec3(0.32, 0.4, 0.55) * light;
  finalColor = vec4(c, 1.0);
}`;

export const screenVertex = `
in vec2 aPosition;
out vec2 vUv;
void main() { vUv = aPosition; gl_Position = vec4(aPosition.x * 2.0 - 1.0, 1.0 - aPosition.y * 2.0, 0.0, 1.0); }`;

// Ground colour times light, plus the shine of a wet road.
export const screenFragment = `
in vec2 vUv;
uniform sampler2D uGround; uniform sampler2D uLight;
uniform vec2 uCam; uniform vec2 uView; uniform float uZoom; uniform float uTime; uniform float uRain; uniform float uRoad;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float centre(float s) {
  return smoothstep(900.0, 2600.0, s) * (120.0 * sin(s / 870.0) + 80.0 * sin(s / 2150.0));
}
vec2 ripples(vec2 w) {
  vec2 total = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = w / 46.0 + float(k) * 17.3, id = floor(q);
    float h = hash(id + float(k)), t = fract(uTime * (0.7 + h * 0.5) + h * 9.0);
    vec2 d = fract(q) - (0.3 + 0.4 * vec2(h, hash(id + 7.7)));
    float r = length(d);
    total += normalize(d + 1e-4) * smoothstep(0.035, 0.0, abs(r - t * 0.28)) * (1.0 - t);
  }
  return total;
}
void main() {
  vec2 world = uCam + (vUv - 0.5) * uView / uZoom;
  float road = smoothstep(4.0, -4.0, abs(world.x - centre(-world.y)) - uRoad);
  vec3 ground = texture(uGround, vUv).rgb;
  vec3 light = texture(uLight, vUv).rgb * 2.0;

  float wet = mix(0.3, 1.0, road) * uRain;
  float puddle = smoothstep(0.46, 0.72, noise(world * vec2(0.009, 0.0045)) * 0.72 + noise(world * 0.031) * 0.28) * wet;
  vec2 ring = ripples(world) * wet;

  // Lights smear towards the viewer on wet asphalt.
  vec3 smear = vec3(0.0);
  float jitter = (noise(world * vec2(0.22, 0.05)) - 0.5) * 0.02;
  for (int i = -4; i <= 4; i++) {
    float o = float(i);
    vec2 uv = vUv + vec2(jitter + ring.x * 0.012, o * 0.022 + ring.y * 0.02);
    smear += texture(uLight, clamp(uv, 0.0, 1.0)).rgb * 2.0 * (1.0 - abs(o) * 0.17);
  }
  smear /= 5.6;
  smear = smear / (1.0 + smear * 0.45);
  vec3 shine = smear * smear * (0.10 * wet + 0.42 * puddle);
  float grit = 0.92 + 0.16 * noise(world * 0.9);
  vec3 c = ground * light * grit * mix(1.0, 0.62, puddle) + shine;
  c += light * light * (abs(ring.x) + abs(ring.y)) * 0.12;
  // Roll off the brightest light so beams keep their shape.
  c = mix(c, 0.7 + 0.3 * (1.0 - exp(-(c - 0.7) / 0.3)), step(0.7, c));
  finalColor = vec4(c, 1.0);
}`;
