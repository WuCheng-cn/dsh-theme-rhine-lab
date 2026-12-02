/* dsh-theme-rhine-lab · ambient stage (WebGL, no dependencies)
   Visual grammar ported from the Rhine Lab reference page:
   a Gerono lemniscate ribbon of paper slabs + drifting dossier cards,
   graded through a filmic pass (aberration / exposure / neutral tone map). */
(function () {
  "use strict";
  if (typeof window === "undefined" || window.RLScene) return;

  var DEG = Math.PI / 180;
  var BAND = 400;
  var CARDS = 16;
  var PULSES = 8;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function jn(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }

  /* ---------- mat4 / mat3 ---------- */
  function m4() { var m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }
  function mul(out, a, b) {
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }
  function perspective(out, fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
    out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
    return out;
  }
  function lookAt(out, eye, center, up) {
    var zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    var zl = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    var xl = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }
  function compose(out, px, py, pz, rx, ry, rz) {
    var cx = Math.cos(rx), sx = Math.sin(rx);
    var cy = Math.cos(ry), sy = Math.sin(ry);
    var cz = Math.cos(rz), sz = Math.sin(rz);
    var r00 = cy * cz + sy * sx * sz, r01 = -cy * sz + sy * sx * cz, r02 = sy * cx;
    var r10 = cx * sz, r11 = cx * cz, r12 = -sx;
    var r20 = -sy * cz + cy * sx * sz, r21 = sy * sz + cy * sx * cz, r22 = cy * cx;
    out[0] = r00; out[1] = r10; out[2] = r20; out[3] = 0;
    out[4] = r01; out[5] = r11; out[6] = r21; out[7] = 0;
    out[8] = r02; out[9] = r12; out[10] = r22; out[11] = 0;
    out[12] = px; out[13] = py; out[14] = pz; out[15] = 1;
    return out;
  }
  function normal3(out, m) {
    out[0] = m[0]; out[1] = m[1]; out[2] = m[2];
    out[3] = m[4]; out[4] = m[5]; out[5] = m[6];
    out[6] = m[8]; out[7] = m[9]; out[8] = m[10];
    return out;
  }

  /* ---------- GL plumbing ---------- */
  function shader(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(s) || "compile failed";
      gl.deleteShader(s);
      throw new Error("shader: " + log);
    }
    return s;
  }
  function program(gl, vsSrc, fsSrc) {
    var p = gl.createProgram();
    gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error("link: " + (gl.getProgramInfoLog(p) || "?"));
    }
    return p;
  }
  function uni(gl, p, names) {
    var out = {};
    for (var i = 0; i < names.length; i++) out[names[i]] = gl.getUniformLocation(p, names[i]);
    return out;
  }

  /* ---------- shader sources ---------- */
  var VS_BAND = [
    "attribute vec3 position;",
    "attribute vec3 normal;",
    "attribute float aIndex;",
    "uniform mat4 uProj, uView, uModel;",
    "uniform mat3 uNrmMat;",
    "uniform float uTime, uFlow, uCount, uRadius, uAspect, uDepth, uTwist, uSpin;",
    "uniform float uThickness, uLean, uWidth, uHeight;",
    "uniform float uAssemble, uAlign, uDisorder;",
    "uniform float uPulseT[8];",
    "uniform float uPulseO[8];",
    "varying vec3 vLocal;",
    "varying vec3 vNrm;",
    "varying float vSeed, vPulse, vParam, vTip;",
    "vec3 rl_curve(float t) { float s = sin(t), c = cos(t); return vec3(uRadius * c, uRadius * uAspect * s * c, uDepth * s); }",
    "float rl_hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }",
    "vec3 rl_rot(vec3 v, vec3 axis, float a) { float s = sin(a), c = cos(a); return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c); }",
    "float rl_back(float x) { float c1 = 1.70158, c3 = c1 + 1.0; float xm = x - 1.0; return 1.0 + c3 * xm * xm * xm + c1 * xm * xm; }",
    "void main() {",
    "  float idx = aIndex;",
    "  float seed = rl_hash11(idx * 1.618 + 4.7);",
    "  float t = 6.2831853 * fract((idx + uFlow) / uCount);",
    "  vec3 p = rl_curve(t);",
    "  vec3 T = normalize(rl_curve(t + 0.002) - rl_curve(t - 0.002));",
    "  vec3 ref = vec3(0.0, 0.0, 1.0);",
    "  vec3 N0 = normalize(ref - dot(ref, T) * T);",
    "  vec3 B0 = cross(T, N0);",
    "  float pulse = 0.0;",
    "  for (int i = 0; i < 8; ++i) {",
    "    float age = uTime - uPulseT[i];",
    "    if (age >= 0.0 && age < 2.6) {",
    "      float front = fract(uPulseO[i] + age * 0.32);",
    "      float d = abs(fract(t / 6.2831853 - front + 0.5) - 0.5);",
    "      float life = smoothstep(0.0, 0.08, age) * exp(-age * 1.5) * (1.0 - smoothstep(2.0, 2.6, age));",
    "      pulse += exp(-d * d * 900.0) * life;",
    "    }",
    "  }",
    "  pulse = min(pulse, 1.4);",
    "  float wave = sin(2.0 * t - uTime * 0.55) * 0.55 + sin(5.0 * t + uTime * 0.31) * 0.12;",
    "  float phi = uTwist * t + wave + uSpin + pulse * 1.3;",
    "  phi += uAlign * sin(1.5707963 - phi);",
    "  phi += (seed - 0.5) * uDisorder * 3.0 + sin(uTime * 9.0 + seed * 40.0) * uDisorder * 0.2;",
    "  vec3 W = cos(phi) * N0 + sin(phi) * B0;",
    "  vec3 H = cross(T, W);",
    "  float lean = uLean + sin(t * 3.0 + uTime * 0.4) * 0.12;",
    "  vec3 Tl = cos(lean) * T + sin(lean) * H;",
    "  H = cross(Tl, W);",
    "  T = Tl;",
    "  float along = fract(t / 6.2831853 - 0.25);",
    "  float win = 0.085;",
    "  float local = clamp((uAssemble * (1.0 + win) - along) / win, 0.0, 1.0);",
    "  float settle = 1.0 - pow(1.0 - local, 3.0);",
    "  float grow = local > 0.0 ? rl_back(local) : 0.0;",
    "  float swing = (1.0 - settle) * 1.1;",
    "  W = rl_rot(W, T, swing);",
    "  H = rl_rot(H, T, swing);",
    "  vec3 Tt = cross(W, H);",
    "  vec3 size = vec3(uThickness, uWidth * (1.0 + pulse * 0.35), uHeight * (1.0 + pulse * 0.9)) * grow;",
    "  vec3 centre = p + H * (pulse * 7.0 + (1.0 - settle) * 16.0);",
    "  vec3 wp = centre + Tt * position.x * size.x + W * position.y * size.y + H * position.z * size.z;",
    "  vec3 wn = Tt * normal.x + W * normal.y + H * normal.z;",
    "  float dt = along - uAssemble * (1.0 + win) + win * 0.5;",
    "  vTip = exp(-dt * dt * 2600.0) * (1.0 - smoothstep(0.9, 1.0, uAssemble));",
    "  vLocal = position;",
    "  vSeed = seed;",
    "  vPulse = pulse;",
    "  vParam = t / 6.2831853;",
    "  vNrm = normalize(uNrmMat * wn);",
    "  gl_Position = uProj * uView * uModel * vec4(wp, 1.0);",
    "}"
  ].join("\n");

  var FS_BAND = [
    "precision highp float;",
    "varying vec3 vLocal;",
    "varying vec3 vNrm;",
    "varying float vSeed, vPulse, vParam, vTip;",
    "uniform float uTime, uCorner, uDenied, uVerify, uGrant, uDark;",
    "void main() {",
    "  vec2 rc = max(abs(vLocal.yz) - vec2(0.5 - uCorner), 0.0);",
    "  if (length(rc) > uCorner) discard;",
    "  vec2 rq = abs(vLocal.yz) * 2.0;",
    "  float rm = max(rq.x, rq.y);",
    "  float onFace = step(0.49, abs(vLocal.x));",
    "  float rim = onFace * smoothstep(0.90, 0.94, rm) * (1.0 - smoothstep(0.97, 0.995, rm));",
    "  vec3 N = normalize(vNrm);",
    "  float l1 = clamp(dot(N, normalize(vec3(-0.32, 0.88, 0.36))), 0.0, 1.0);",
    "  float l2 = clamp(dot(N, normalize(vec3(0.82, 0.16, -0.55))), 0.0, 1.0);",
    "  vec3 paper = mix(vec3(0.982, 0.960, 0.921), vec3(0.235, 0.235, 0.245), uDark);",
    "  vec3 graphite = vec3(0.062, 0.064, 0.070);",
    "  vec3 body = mix(paper, graphite, uDenied) * (0.96 + vSeed * 0.06);",
    "  vec3 col = body * (0.56 + 0.46 * l1 + 0.10 * l2);",
    "  vec3 orange = vec3(1.0, 0.482, 0.0);",
    "  vec3 lime = vec3(0.725, 0.894, 0.196);",
    "  vec3 glow = vec3(0.0);",
    "  float scan = smoothstep(0.55, 1.0, sin(vParam * 18.849556 - uTime * 2.4));",
    "  glow += rim * orange * (0.28 + 1.55 * scan) * (0.35 + 0.65 * uDenied);",
    "  glow += vPulse * rim * mix(lime * 0.9, orange * 1.4, uDenied);",
    "  glow += uVerify * rim * orange * 0.9 * step(0.55, fract(vParam * 18.0 - uTime * 1.2));",
    "  glow += uGrant * rim * lime * 1.25;",
    "  glow += vTip * rim * vec3(1.0, 0.92, 0.80) * 1.45;",
    "  col += glow;",
    "  col *= 1.0 - 0.16 * (1.0 - min(abs(vLocal.x) * 2.0, 1.0)) * (1.0 - rim);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  var VS_CARD = [
    "attribute vec3 position;",
    "attribute vec3 normal;",
    "attribute float aIndex;",
    "uniform mat4 uProj, uView, uModel;",
    "uniform mat3 uNrmMat;",
    "uniform float uTime, uFlow, uCount, uWidth, uThickness, uReveal;",
    "varying vec3 vLocal;",
    "varying vec3 vNrm;",
    "varying vec2 vCardUv;",
    "varying float vShade;",
    "vec3 rl_path(float s) {",
    "  return vec3(-338.0 + 52.0 * s + 34.0 * sin(s * 3.6), -150.0 + 205.0 * s + 18.0 * sin(s * 5.0), 430.0 - 350.0 * s);",
    "}",
    "vec3 rl_rot(vec3 v, vec3 axis, float a) { float s = sin(a), c = cos(a); return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c); }",
    "void main() {",
    "  float idx = aIndex;",
    "  float s = fract((idx + uFlow) / uCount);",
    "  vec3 p = rl_path(s);",
    "  vec3 T = normalize(rl_path(s + 0.002) - rl_path(s - 0.002));",
    "  vec3 F = normalize(T * 0.55 + vec3(0.42, 0.18, 0.78));",
    "  vec3 W = normalize(cross(vec3(0.0, 1.0, 0.0), F));",
    "  vec3 H = cross(F, W);",
    "  float roll = -0.35 + s * 1.15 + sin(uTime * 0.6 + idx) * 0.02;",
    "  W = rl_rot(W, F, roll);",
    "  H = rl_rot(H, F, roll);",
    "  float fade = smoothstep(0.0, 0.07, s) * (1.0 - smoothstep(0.86, 1.0, s));",
    "  fade *= clamp(uReveal * 1.5 - s * 0.45, 0.0, 1.0);",
    "  vec3 size = vec3(uWidth, uWidth * 0.72, uThickness) * fade;",
    "  vec3 wp = p + W * position.x * size.x + H * position.y * size.y + F * position.z * size.z;",
    "  vec3 wn = W * normal.x + H * normal.y + F * normal.z;",
    "  vLocal = position;",
    "  vCardUv = vec2(position.x + 0.5, 0.5 - position.y);",
    "  vShade = 0.90 + 0.10 * sin(idx * 2.3);",
    "  vNrm = normalize(uNrmMat * wn);",
    "  gl_Position = uProj * uView * uModel * vec4(wp, 1.0);",
    "}"
  ].join("\n");

  var FS_CARD = [
    "precision highp float;",
    "varying vec3 vLocal;",
    "varying vec3 vNrm;",
    "varying vec2 vCardUv;",
    "varying float vShade;",
    "uniform float uDark, uDenied;",
    "float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }",
    "void main() {",
    "  vec2 rq = max(abs(vLocal.xy) * vec2(1.0, 0.72) - vec2(0.45, 0.31), 0.0);",
    "  if (length(rq) > 0.05) discard;",
    "  vec3 paper = mix(vec3(0.945, 0.925, 0.890), vec3(0.16, 0.163, 0.170), uDark);",
    "  vec3 ink = mix(vec3(0.10, 0.10, 0.11), vec3(0.86, 0.85, 0.82), uDark);",
    "  float near = length(abs(vLocal.xy) * vec2(1.0, 0.72) - vec2(0.45, 0.31));",
    "  vec3 col = paper * vShade;",
    "  float rules = 0.0;",
    "  for (int i = 0; i < 6; ++i) {",
    "    float fi = float(i);",
    "    float y = 0.30 - fi * 0.115;",
    "    float w = 0.10 + 0.62 * h11(fi * 3.7 + 1.3);",
    "    rules += (1.0 - smoothstep(0.0, 0.006, abs(vCardUv.y - 0.5 + y))) * step(vCardUv.x, w);",
    "  }",
    "  col = mix(col, col * 0.55, clamp(rules, 0.0, 1.0) * 0.9);",
    "  float mark = step(0.10, vCardUv.x) * step(vCardUv.x, 0.19) * step(0.80, vCardUv.y) * step(vCardUv.y, 0.89);",
    "  col = mix(col, vec3(1.0, 0.482, 0.0), mark * 0.92);",
    "  float border = smoothstep(0.0, 0.012, near) * (1.0 - smoothstep(0.012, 0.028, near));",
    "  col = mix(col, ink * 0.6, border * 0.5);",
    "  col = mix(col, col * 0.4, uDenied * 0.85);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  var VS_GRADE = [
    "attribute vec2 aPos;",
    "varying vec2 vUv;",
    "void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }"
  ].join("\n");

  var FS_GRADE = [
    "precision highp float;",
    "uniform sampler2D uTex;",
    "uniform vec2 uRes;",
    "uniform vec2 uCentre;",
    "uniform float uTime, uGlitch, uAberration, uVignette, uExposure, uSat;",
    "varying vec2 vUv;",
    "float g_hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }",
    "vec3 g_neutral(vec3 color) {",
    "  const float sc = 0.76;",
    "  const float desat = 0.15;",
    "  float x = min(color.r, min(color.g, color.b));",
    "  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;",
    "  color -= offset;",
    "  float peak = max(color.r, max(color.g, color.b));",
    "  if (peak < sc) return color;",
    "  const float d = 1.0 - sc;",
    "  float np = 1.0 - d * d / (peak + d - sc);",
    "  color *= np / peak;",
    "  float g = 1.0 - 1.0 / (desat * (peak - np) + 1.0);",
    "  return mix(color, vec3(np), g);",
    "}",
    "vec3 g_toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }",
    "void main() {",
    "  vec2 uv = vUv;",
    "  float g = clamp(uGlitch, 0.0, 1.0);",
    "  float tick = floor(uTime * 28.0);",
    "  if (g > 0.001) {",
    "    float band = floor(uv.y * 46.0);",
    "    float on = step(1.0 - g * 0.55, g_hash(vec2(band, tick)));",
    "    uv.x += (g_hash(vec2(band * 1.7, tick + 3.0)) - 0.5) * 0.09 * g * on;",
    "  }",
    "  vec2 d = uv - uCentre;",
    "  float ca = uAberration * dot(d, d) + g * 0.010;",
    "  vec4 base = texture2D(uTex, uv);",
    "  vec4 rc = texture2D(uTex, uv + d * ca);",
    "  vec4 bc = texture2D(uTex, uv - d * ca);",
    "  vec3 lin = vec3(rc.r, base.g, bc.b);",
    "  vec3 col = g_toSrgb(clamp(g_neutral(lin * uExposure), 0.0, 1.0));",
    "  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uSat);",
    "  float a = max(base.a, max(rc.a, bc.a));",
    "  float r2 = length((vUv - 0.5) * vec2(uRes.x / max(uRes.y, 1.0), 1.0));",
    "  col *= 1.0 - uVignette * smoothstep(0.40, 1.30, r2);",
    "  float grain = g_hash(uv * uRes + fract(uTime) * 97.1) - 0.5;",
    "  col += grain * 0.045 * a;",
    "  gl_FragColor = vec4(col, a);",
    "}"
  ].join("\n");

  /* ---------- geometry ---------- */
  function boxGeometry() {
    var faces = [
      [1, 0, 0, 0, 1, 0, 0, 0, 1],
      [-1, 0, 0, 0, 0, 1, 0, 1, 0],
      [0, 1, 0, 0, 0, 1, 1, 0, 0],
      [0, -1, 0, 1, 0, 0, 0, 0, 1],
      [0, 0, 1, 1, 0, 0, 0, 1, 0],
      [0, 0, -1, 0, 1, 0, 1, 0, 0]
    ];
    var pos = [], nrm = [], idx = [], n = 0;
    for (var f = 0; f < faces.length; f++) {
      var q = faces[f];
      var nx = q[0], ny = q[1], nz = q[2];
      var ux = q[3], uy = q[4], uz = q[5];
      var vx = q[6], vy = q[7], vz = q[8];
      var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (var c = 0; c < 4; c++) {
        var a = corners[c][0] * 0.5, b = corners[c][1] * 0.5;
        pos.push(nx * 0.5 + ux * a + vx * b, ny * 0.5 + uy * a + vy * b, nz * 0.5 + uz * a + vz * b);
        nrm.push(nx, ny, nz);
      }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      n += 4;
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx) };
  }

  function quadGeometry() {
    var pos = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
    var nrm = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    var idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
    return { pos: pos, nrm: nrm, idx: idx };
  }

  /* ---------- mount ---------- */
  window.RLScene = function (canvas, cfg) {
    cfg = cfg || {};
    var attrs = { alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: "high-performance" };
    var gl = canvas.getContext("webgl2", attrs);
    var gl2 = !!gl;
    if (!gl) gl = canvas.getContext("webgl", attrs) || canvas.getContext("experimental-webgl", attrs);
    if (!gl) throw new Error("WebGL unavailable");
    var inst = gl2 ? null : gl.getExtension("ANGLE_instanced_arrays");
    if (!gl2 && !inst) throw new Error("instancing unavailable");

    function divisor(loc, n) {
      if (loc < 0) return;
      if (gl2) gl.vertexAttribDivisor(loc, n);
      else inst.vertexAttribDivisorANGLE(loc, n);
    }
    function drawInst(count, instCount) {
      if (gl2) gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, instCount);
      else inst.drawElementsInstancedANGLE(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, instCount);
    }

    var bandP = program(gl, VS_BAND, FS_BAND);
    var cardP = program(gl, VS_CARD, FS_CARD);
    var gradeP = program(gl, VS_GRADE, FS_GRADE);

    var UB = uni(gl, bandP, ["uProj", "uView", "uModel", "uNrmMat", "uTime", "uFlow", "uCount", "uRadius", "uAspect", "uDepth", "uTwist", "uSpin", "uThickness", "uLean", "uWidth", "uHeight", "uAssemble", "uAlign", "uDisorder", "uPulseT", "uPulseO", "uCorner", "uDenied", "uVerify", "uGrant", "uDark"]);
    var UC = uni(gl, cardP, ["uProj", "uView", "uModel", "uNrmMat", "uTime", "uFlow", "uCount", "uWidth", "uThickness", "uReveal", "uDark", "uDenied"]);
    var UG = uni(gl, gradeP, ["uTex", "uRes", "uCentre", "uTime", "uGlitch", "uAberration", "uVignette", "uExposure", "uSat"]);

    var box = boxGeometry();
    var quad = quadGeometry();

    function buffer(kind, data) {
      var b = gl.createBuffer();
      gl.bindBuffer(kind, b);
      gl.bufferData(kind, data, gl.STATIC_DRAW);
      return b;
    }

    function packGeo(g, count) {
      var indices = new Float32Array(count);
      for (var i = 0; i < count; i++) indices[i] = i;
      return {
        pos: buffer(gl.ARRAY_BUFFER, g.pos),
        nrm: buffer(gl.ARRAY_BUFFER, g.nrm),
        idx: buffer(gl.ELEMENT_ARRAY_BUFFER, g.idx),
        inst: buffer(gl.ARRAY_BUFFER, indices),
        count: g.idx.length
      };
    }

    var gBand = packGeo(box, BAND);
    var gCard = packGeo(quad, CARDS);
    var triBuf = buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]));

    var fb = gl.createFramebuffer();
    var fbTex = gl.createTexture();
    var fbDepth = gl.createRenderbuffer();
    var W = 0, H = 0;

    function allocFB(w, h) {
      gl.bindTexture(gl.TEXTURE_2D, fbTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fbTex, 0);
      gl.bindRenderbuffer(gl.RENDERBUFFER, fbDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fbDepth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    var proj = m4(), view = m4(), model = m4(), nrmMat = new Float32Array(9);

    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) { w = canvas.parentNode ? canvas.parentNode.clientWidth : 0; h = canvas.parentNode ? canvas.parentNode.clientHeight : 0; }
      if (!w || !h) { w = window.innerWidth; h = window.innerHeight; }
      var s = Math.min(window.devicePixelRatio || 1, 1.6) * 1.15;
      var cw = Math.max(2, Math.round(w * s)), ch = Math.max(2, Math.round(h * s));
      if (cw === W && ch === H) return;
      W = cw; H = ch;
      canvas.width = cw; canvas.height = ch;
      allocFB(cw, ch);
      perspective(proj, 30 * DEG, cw / ch, 20, 6000);
    }

    var S = {
      t: 0, flow: 0, cardFlow: 0, spin: 0,
      assemble: 1, anim: 0,
      verify: 0, verifyT: 0, denied: 0, deniedT: 0, granted: 0,
      glitch: 0, gPeak: 0, gUntil: -1,
      px: 0, py: 0, pxT: 0, pyT: 0,
      reveal: 0, dolly: 0, dark: 0, darkT: 0, animDur: 2.4
    };
    var pulseT = new Float32Array(PULSES), pulseO = new Float32Array(PULSES);
    for (var i = 0; i < PULSES; i++) { pulseT[i] = -99; pulseO[i] = 0.35; }
    var pulseIdx = 0;

    var raf = 0, running = true, last = 0, frames = 0;

    function update(dt) {
      S.t += dt;
      S.verify = jn(S.verify, S.verifyT, 5, dt);
      S.denied = jn(S.denied, S.deniedT, 26, dt);
      S.glitch = S.t < S.gUntil ? Math.max(S.glitch, S.gPeak) : jn(S.glitch, 0, 14, dt);
      S.granted = Math.max(0, S.granted - dt * 0.7);
      S.px = jn(S.px, S.pxT, 2.2, dt);
      S.py = jn(S.py, S.pyT, 2.2, dt);
      S.flow = (S.flow + dt * (1.5 + S.verify * 3.4 + S.granted * 3)) % BAND;
      S.cardFlow = (S.cardFlow + dt * (0.5 + S.verify * 0.8 + S.granted * 0.4)) % CARDS;
      S.reveal = Math.min(1, S.reveal + dt * 0.55);
      S.spin += dt * (0.05 + S.verify * 1.3);
      S.dolly = jn(S.dolly, S.verify * 70, 2, dt);
      var target = (S.darkT ? 1 : 0);
      if (frames % 20 === 0) { try { S.darkT = document.body && document.body.hasAttribute("data-ds-dark-theme") ? 1 : 0; } catch (e) {} }
      S.dark = jn(S.dark, target, 4, dt);
      if (S.anim > 0) {
        var be = Math.max(0, Math.min(1, (S.t - S.anim) / (S.animDur || 2.4)));
        S.assemble = 0.5 - 0.5 * Math.cos(Math.PI * be);
        if (be >= 1) { S.anim = 0; S.assemble = 1; }
      }
    }

    function bind(p, name, b, size) {
      var loc = gl.getAttribLocation(p, name);
      if (loc < 0) return -1;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return loc;
    }

    function draw() {
      if (frames % 20 === 0) resize();
      var ease = 1 - Math.pow(1 - S.assemble, 3);
      var tanV = Math.tan(15 * DEG);
      var aspect = (W > 0 && H > 0) ? W / H : 1.5;
      var dH = 196 / tanV;
      var dW = 362 / (tanV * Math.max(aspect, 0.4));
      var dFit = Math.max(dH, dW * 0.82);
      var dist = dFit + (1 - ease) * 340 - S.dolly;
      var cz = dist + 0;
      var eyeY = 60 + S.py * 24;
      lookAt(view, [S.px * 40, eyeY, cz], [S.px * 10, S.py * 12, 0], [0, 1, 0]);
      compose(model, -10, 0, 0,
        (16 + Math.sin(S.t * 0.11) * 3 + S.py * 1.6) * DEG,
        (Math.sin(S.t * 0.07) * 9 - (1 - ease) * 32 + S.px * 2.2) * DEG,
        -2 * DEG);
      normal3(nrmMat, model);

      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      /* ribbon */
      gl.useProgram(bandP);
      bind(bandP, "position", gBand.pos, 3);
      bind(bandP, "normal", gBand.nrm, 3);
      var bandInst = bind(bandP, "aIndex", gBand.inst, 1);
      divisor(bandInst, 1);
      gl.uniformMatrix4fv(UB.uProj, false, proj);
      gl.uniformMatrix4fv(UB.uView, false, view);
      gl.uniformMatrix4fv(UB.uModel, false, model);
      gl.uniformMatrix3fv(UB.uNrmMat, false, nrmMat);
      gl.uniform1f(UB.uTime, S.t);
      gl.uniform1f(UB.uFlow, S.flow);
      gl.uniform1f(UB.uCount, BAND);
      gl.uniform1f(UB.uRadius, 285);
      gl.uniform1f(UB.uAspect, 0.95);
      gl.uniform1f(UB.uDepth, 95);
      gl.uniform1f(UB.uTwist, 1);
      gl.uniform1f(UB.uSpin, S.spin);
      gl.uniform1f(UB.uThickness, 4.2);
      gl.uniform1f(UB.uLean, 0.62);
      gl.uniform1f(UB.uWidth, 84);
      gl.uniform1f(UB.uHeight, 84);
      gl.uniform1f(UB.uAssemble, S.assemble);
      gl.uniform1f(UB.uAlign, S.verify * 0.5);
      gl.uniform1f(UB.uDisorder, S.deniedT * 0.12 + S.denied * 0.02);
      gl.uniform1f(UB.uCorner, 0.14);
      gl.uniform1f(UB.uDenied, S.denied);
      gl.uniform1f(UB.uVerify, S.verify);
      gl.uniform1f(UB.uGrant, S.granted);
      gl.uniform1f(UB.uDark, S.dark);
      gl.uniform1fv(UB.uPulseT, pulseT);
      gl.uniform1fv(UB.uPulseO, pulseO);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gBand.idx);
      drawInst(gBand.count, BAND);

      /* grade */
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(gradeP);
      var aPos = gl.getAttribLocation(gradeP, "aPos");
      gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fbTex);
      gl.uniform1i(UG.uTex, 0);
      gl.uniform2f(UG.uRes, W, H);
      gl.uniform2f(UG.uCentre, 0.5, 0.5);
      gl.uniform1f(UG.uTime, S.t);
      gl.uniform1f(UG.uGlitch, S.glitch);
      gl.uniform1f(UG.uAberration, 0.0016);
      gl.uniform1f(UG.uVignette, 0.22);
      gl.uniform1f(UG.uExposure, 1.05);
      gl.uniform1f(UG.uSat, 0.72);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      frames++;
      void cfg;
    }

    function loop(now) {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      if (!last) last = now;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      update(dt);
      try { draw(); } catch (e) { stop(); report(e); }
    }

    function report(e) {
      try { if (window.__rlTheme && window.__rlTheme.report) window.__rlTheme.report("gl: " + (e && e.message || e)); } catch (e2) {}
    }

    function stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    var ro = null;
    try {
      if (window.ResizeObserver) {
        ro = new ResizeObserver(function () { resize(); });
        ro.observe(canvas);
      }
    } catch (e) {}

    resize();
    raf = requestAnimationFrame(loop);

    var api = {
      el: canvas,
      pointer: function (nx, ny) { S.pxT = clamp(nx, -1, 1); S.pyT = clamp(ny, -1, 1); },
      assemble: function (sec) { S.assemble = 0; S.reveal = 0; S.animDur = sec || 2.4; S.anim = S.t; },
      pulse: function () { var i = pulseIdx++ % PULSES; pulseT[i] = S.t; pulseO[i] = Math.random(); },
      glitch: function (amp, ms) { S.gPeak = clamp(amp, 0, 1); S.gUntil = S.t + (ms || 200) / 1000; },
      verify: function (on) { S.verifyT = on ? 1 : 0; },
      deny: function (ms) {
        S.deniedT = 1;
        setTimeout(function () { S.deniedT = 0; }, ms || 1400);
      },
      grant: function () { S.granted = 1; },
      still: function () { stop(); },
      state: S
    };
    return api;
  };
})();
