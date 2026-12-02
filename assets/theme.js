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

/* dsh-theme-rhine-lab — client runtime: boot sequence, frame decorations, DOM probe */
(function () {
  "use strict";
  if (window.__rlTheme) return;
  window.__rlTheme = { v: 1, startedAt: Date.now() };

  var doc = document;
  var done = false;

  /* the theme ships as paper stock: drop the app dark flag so every token resolves warm */
  /* The reference page is always light, but the app keys a lot of component
     CSS (static neutrals, per-component night overrides) off
     body[data-ds-dark-theme]. Stripping it for good kept those branches light
     while our palette went dark, so now the attribute follows the switch:
     present exactly when the theme is night. */
  function forcePaper() {
    try {
      var h = doc.documentElement, b = doc.body;
      if (h && h.hasAttribute("data-ds-dark-theme")) h.removeAttribute("data-ds-dark-theme");
      if (!b) return;
      var has = b.hasAttribute("data-ds-dark-theme");
      if (darkOn && !has) b.setAttribute("data-ds-dark-theme", "");
      else if (!darkOn && has) b.removeAttribute("data-ds-dark-theme");
    } catch (e) {}
  }
  forcePaper();
  var reduce = false;
  try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches } catch (e) {}

  var boot = doc.getElementById("rl-boot");
  var logEl = doc.getElementById("rl-boot-log");
  var barEl = doc.getElementById("rl-boot-bar");
  var pctEl = doc.getElementById("rl-boot-pct");
  var stateEl = doc.getElementById("rl-boot-state");
  var ringEl = boot ? boot.querySelector(".rl-ring") : null;
  var glyphEl = boot ? boot.querySelector(".rl-glyphs") : null;

  var STEPS = [
    ["Mounting personnel archive", "OK"],
    ["Decrypting file RL-0721", "OK"],
    ["Calibrating optical feed", "OK"],
    ["Verifying operator identity", "PASS"]
  ];

  function pad(n) { return n < 10 ? "0" + n : String(n) }
  function pct(v) { return v < 10 ? "00" + v : v < 100 ? "0" + v : String(v) }

  var shown = 0, lines = [];
  function addLine(i) {
    if (!logEl || lines[i]) return;
    lines[i] = 1;
    var li = doc.createElement("li");
    var b = doc.createElement("b");
    b.textContent = STEPS[i][0];
    var it = doc.createElement("i");
    it.textContent = STEPS[i][1];
    li.appendChild(b);
    li.appendChild(it);
    logEl.appendChild(li);
    requestAnimationFrame(function () { li.setAttribute("data-in", "") });
    while (logEl.children.length > 4) logEl.removeChild(logEl.firstChild);
  }

  function paint(v) {
    v = Math.max(0, Math.min(100, Math.round(v)));
    if (barEl) barEl.style.width = v + "%";
    if (pctEl) pctEl.textContent = pct(v);
    if (ringEl) ringEl.style.strokeDashoffset = String(1 - v / 100);
    var i = Math.min(STEPS.length - 1, Math.floor((v / 100) * STEPS.length));
    addLine(i);
    if (stateEl) stateEl.textContent = v >= 100 ? "standing by" : v > 66 ? "verifying" : v > 33 ? "decrypting" : "mounting";
  }

  var start = Date.now();
  var DUR = reduce ? 0 : 1500;

  function tick() {
    if (done) return;
    var t = Math.min(1, (Date.now() - start) / DUR);
    var eased = 1 - Math.pow(1 - t, 2.2);
    paint(eased * 100);
    if (t < 1) requestAnimationFrame(tick);
    else { paint(100); if (glyphEl) glyphEl.style.opacity = "1"; }
  }

  function appReady() {
    var root = doc.getElementById("root");
    return !!(root && root.childElementCount > 0);
  }

  function finish(reason) {
    if (done) return;
    done = true;
    paint(100);
    if (!boot) return;
    boot.setAttribute("data-out", "");
    setTimeout(function () {
      if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
    }, reduce ? 0 : 520);
    setTimeout(stageAssemble, 300);
    window.__rlTheme.endReason = reason;
    window.__rlTheme.bootMs = Date.now() - start;
    setTimeout(frame, 240);
  }

  function skip() {
    if (appReady()) finish("skip");
    else { /* the app is not painted yet: keep the overlay, but speed it up */
      start = Date.now() - DUR;
      requestAnimationFrame(tick);
    }
  }

  /* --- frame decorations ------------------------------------------------ */
  function frame() {
    if (doc.getElementById("rl-frame")) return;
    var f = doc.createElement("div");
    f.id = "rl-frame";
    f.setAttribute("aria-hidden", "true");
    f.innerHTML = '<i class="rl-c rl-c1"></i><i class="rl-c rl-c2"></i><i class="rl-c rl-c3"></i><i class="rl-c rl-c4"></i>' +
      '<div class="rl-stamp"><b>RHINE LAB</b><span>ANALYSIS OS · RL-0721</span></div>' +
      '<i class="rl-noise"></i>';
    doc.body.appendChild(f);
  }

  /* --- wiring ----------------------------------------------------------- */
  if (boot) {
    doc.addEventListener("keydown", skip, true);
    boot.addEventListener("pointerdown", skip, true);
    requestAnimationFrame(tick);
    var minDeadline = start + DUR + 40;
    var iv = setInterval(function () {
      if (done) return clearInterval(iv);
      if (Date.now() < minDeadline) return;
      if (appReady() || Date.now() - start > 9000) { clearInterval(iv); finish(appReady() ? "ready" : "timeout"); }
    }, 120);
  } else {
    setTimeout(frame, 400);
    setTimeout(stageAssemble, 700);
  }

  doc.documentElement.setAttribute("data-rl", "on");

  /* --- ambient stage ------------------------------------------------ */
  /* The reference page renders itself: a same-origin frame loads
     /dsh-rhine/stage.html — the original profile HTML plus one extra
     <style> that hides its foreground — so the ribbon, the grain, the
     lighting and the boot timeline are the original code at work, not a
     reimplementation of it. If that frame never comes alive the
     hand-written canvas scene takes over instead of a blank backdrop. */
  var FRAME_SRC = "/dsh-rhine/stage.html";
  var stageFrame = null, stage = null, stageWant = false, fallbackApi = null, stageWin = null;
  var DARK_KEY = "rl-dark", darkOn = false, toggleBtn = null, shiftPx = null, shiftRO = null;
  var shiftTries = 0, shiftRaf = 0, resizeTimer = 0;
  var NOOP = function () {};
  var STAGE_NOOP = { pointer: NOOP, pulse: NOOP, verify: NOOP, glitch: NOOP, grant: NOOP, assemble: NOOP, setBusy: NOOP };

  function centreCol() {
    return doc.querySelector(".mP3x-q_centerCol") || null;
  }

  /* true once the reference page has left its boot state; a frame we are not
     allowed to inspect is assumed healthy rather than replaced */
  function frameAlive() {
    try {
      var d = stageFrame && stageFrame.contentDocument;
      if (!d || !d.body) return false;
      return String(d.body.className || "").indexOf("booting") < 0;
    } catch (e) {
      return true;
    }
  }

  function mountFrame() {
    if (stageFrame) return true;
    if (!doc.body || !doc.getElementById("root")) return false;
    var f = doc.createElement("iframe");
    f.id = "rl-stage";
    f.setAttribute("aria-hidden", "true");
    f.setAttribute("tabindex", "-1");
    f.setAttribute("scrolling", "no");
    f.setAttribute("title", "Rhine Lab analysis stage");
    f.src = FRAME_SRC;
    doc.body.insertBefore(f, doc.body.firstChild);
    stageFrame = f;
    stage = STAGE_NOOP;
    f.addEventListener("load", function () {
      stageWin = f.contentWindow;
      syncShift();
      syncDark(false);

      setTimeout(function () { perfCheck(1); }, 4000);
      setTimeout(function () { perfCheck(2); }, 11000);
      setTimeout(function () { perfCheck(3); }, 24000);
      setTimeout(function () { perfCheck(4); }, 48000);
    });
    return true;
  }

  function mountFallback() {
    if (fallbackApi || !window.RLScene) return false;
    var col = centreCol();
    if (!col) return false;
    var anchored = false;
    try {
      if (getComputedStyle(col).position === "static") { col.style.position = "relative"; anchored = true; }
    } catch (e) {}
    var cv = doc.getElementById("rl-gl");
    if (!cv) {
      cv = doc.createElement("canvas");
      cv.id = "rl-gl";
      cv.setAttribute("aria-hidden", "true");
      col.insertBefore(cv, col.firstChild);
    }
    try {
      fallbackApi = window.RLScene(cv, {});
      stage = fallbackApi;
      var cr = col.getBoundingClientRect();

      window.__rlTheme.stage = fallbackApi;
      if (stageWant) fallbackApi.assemble(2.4);
      return true;
    } catch (e) {

      if (cv && cv.parentNode) cv.parentNode.removeChild(cv);
      stage = STAGE_NOOP;
      return false;
    }
  }

  /* --- the reference page, driven from the outside --------------------- */
  /* stage.html exposes the page's own scene object as window.__stage, so the
     app can drive the exact same state machine instead of faking one */
  function frameDoc() {
    try { return stageFrame && stageFrame.contentDocument; } catch (e) { return null }
  }

  function frameCss(id, text) {
    var d = frameDoc();
    if (!d || !d.head) return false;
    var el = d.getElementById(id);
    if (!el) { el = d.createElement("style"); el.id = id; d.head.appendChild(el); }
    el.textContent = text;
    return true;
  }

  function stageApi() {
    try {
      var w = stageFrame && stageFrame.contentWindow;
      var st = w && w.__stage;
      return st && typeof st.setState === "function" ? st : null;
    } catch (e) { return null }
  }

  /* the ribbon is composed around the frame's centre; the conversation
     column is not, because the sidebar sits on the left. Slide the canvas
     by the difference so the sculpture centres on the chat, as asked. */
  function syncShift(force) {
    var col = centreCol();
    if (!col) {
      /* the column mounts after the frame's load event, so the first
         attempt is always early: keep trying instead of giving up */
      if (shiftTries < 60) {
        shiftTries++;
        setTimeout(syncShift, shiftTries < 12 ? 150 : 600);
      }
      return;
    }
    shiftTries = 0;
    if (!shiftRO && window.ResizeObserver) {
      try { shiftRO = new ResizeObserver(function () { queueShift(); }); shiftRO.observe(col); } catch (e) {}
    }
    var r = col.getBoundingClientRect();
    if (!r.width) return;
    var dx = Math.round(r.left + r.width / 2 - window.innerWidth / 2);
    if (dx === shiftPx && !force) return;
    shiftPx = dx;
    frameCss("rl-stage-shift", "#gl{transform:translate3d(" + dx + "px,0,0)!important}");
  }

  /* the observer fires for every frame of the track transition: fold the
     writes into one per animation frame so the ribbon glides, not stutters */
  function queueShift() {
    if (shiftRaf) return;
    shiftRaf = requestAnimationFrame(function () { shiftRaf = 0; syncShift(); });
  }

  /* day / night is the page's own denied state: html.denied flips --dn and the
     scene glitches across with it, so the switch inherits the original beat */
  function syncDark(animate) {
    try { doc.documentElement.toggleAttribute("data-rl-dark", darkOn); } catch (e) {}
    forcePaper();
    var d = frameDoc();
    try { if (d && d.documentElement) d.documentElement.classList.toggle("denied", darkOn); } catch (e) {}
    var api = stageApi();
    if (api) {
      try { api.setState({ denied: darkOn ? 1 : 0, verify: busyOn ? 1 : 0 }); } catch (e) {}
      if (animate) {
        try { api.glitch(1, 300); } catch (e) {}
        try { api.pulse(0.5); } catch (e) {}
      }
    }
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", darkOn ? "true" : "false");
      toggleBtn.setAttribute("title", darkOn ? "NIGHT · CLICK FOR DAY" : "DAY · CLICK FOR NIGHT");
      var lab = toggleBtn.querySelector(".rl-label");
      if (lab) lab.textContent = darkOn ? "NIGHT" : "DAY";
    }
  }

  function buildToggle() {
    if (toggleBtn || !doc.body) return;
    var b = doc.createElement("button");
    b.id = "rl-dark-toggle";
    b.type = "button";
    b.setAttribute("aria-label", "Toggle day and night");
    b.innerHTML = '<i class="rl-mark" aria-hidden="true"></i><span class="rl-label">DAY</span>';
    b.addEventListener("click", function (e) {
      e.preventDefault();
      darkOn = !darkOn;
      try { localStorage.setItem(DARK_KEY, darkOn ? "1" : "0"); } catch (err) {}
      syncDark(true);
    });
    doc.body.appendChild(b);
    toggleBtn = b;
  }

  /* typing in the reference pulses the sculpture on every keystroke
     (at.pulse(.25 + random*.1)); give the composer the same reflex */
  function typingPulse(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var tag = String(t.tagName || "").toLowerCase();
    if (tag !== "textarea" && tag !== "input" && !t.isContentEditable) return;
    var api = stageApi();
    if (api) { try { api.pulse(0.25 + Math.random() * 0.1); } catch (err) {} }
  }

  /* the page already walks a 4-step quality ladder on its own; nudge it down
     once on slow machines so the app is not stuck behind a heavy first tier */
  /* last resort for weak GPUs: the page caps its pixel ratio at min(dpr, ladder)
     and re-applies it on every tier() call, so overriding dpr from outside and
     re-applying the same tier is enough to render fewer device pixels */
  function capDpr(v) {
    try {
      Object.defineProperty(stageFrame.contentWindow, "devicePixelRatio", {
        configurable: true,
        get: function () { return v; }
      });
      var api = stageApi();
      if (api && api.tier && api._dbg) api.tier(api._dbg().tier | 0);
      return true;
    } catch (e) { return false }
  }

  function perfCheck(step) {
    var api = stageApi();
    if (!api || !api._dbg) return;
    var dbg = null;
    try { dbg = api._dbg(); } catch (e) { return }
    if (!dbg) return;
    var fps = parseFloat(dbg.fps);

    if (!(fps > 0) || fps === Infinity) return;
    if (!api.tier) return;
    if (step === 1 && fps < 40) { try { api.tier(fps < 26 ? 3 : 2); } catch (e) {} }
    else if (step === 2 && fps < 46) { try { api.tier(Math.min(3, (dbg.tier | 0) + 1)); } catch (e) {} }
    else if (step === 3 && fps < 30 && (dbg.tier | 0) >= 3) {
      capDpr(0.75);
    }
  }

  /* a pane sliding in should shove the sculpture, the way the reference page
     reacts to its own panels; a flat backdrop behind glass reads as a photo */
  function watchPanes() {
    var layer = doc.querySelector('.mP3x-q_overlayLayer');
    if (!layer) { setTimeout(watchPanes, 1500); return; }
    try {
      new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i++) {
          if (!list[i].addedNodes || !list[i].addedNodes.length) continue;
          var api = stageApi();
          if (api) {
            try { api.pulse(0.45); } catch (e) {}
            try { api.glitch(0.22, 240); } catch (e) {}
          }
          return;
        }
      }).observe(layer, { childList: true });
    } catch (e) {}
  }
  setTimeout(watchPanes, 2000);

  try { darkOn = localStorage.getItem(DARK_KEY) === "1"; } catch (e) {}
  /* paint night before the first frame when it was left on, then again once
     the stage exists so the sculpture crosses over with it */
  syncDark(false);
  setTimeout(buildToggle, 1200);

  setTimeout(syncDark, 1500);
  doc.addEventListener("input", typingPulse, true);
  try {
    var shiftTimer = 0;
    window.addEventListener("resize", function () {
      if (shiftTimer) clearTimeout(shiftTimer);
      shiftTimer = setTimeout(syncShift, 180);
    });
  } catch (e) {}

  function ensureFrame() {
    if (!mountFrame()) { setTimeout(ensureFrame, 150); return; }
    setTimeout(function () {
      if (frameAlive()) return;

      try { if (stageFrame && stageFrame.parentNode) stageFrame.parentNode.removeChild(stageFrame); } catch (e) {}
      stageFrame = null;
      stage = null;
      mountFallback();
    }, 9000);
  }
  ensureFrame();

  function stageAssemble() {
    stageWant = true;
    if (fallbackApi) fallbackApi.assemble(2.4);
  }
  window.__rlTheme.assemble = stageAssemble;

  /* the reference page parses the pointer itself; hand it the same motion
     inside the frame so the ribbon keeps its parallax */
  var pointerPoint = null, pointerFrame = 0;
  function flushPointer() {
    pointerFrame = 0;
    var at = pointerPoint;
    pointerPoint = null;
    if (!at || !stageFrame) return;
    try {
      var w = stageFrame.contentWindow;
      if (!w || !w.document) return;
      var ev = new w.PointerEvent("pointermove", { clientX: at[0], clientY: at[1], bubbles: true });
      w.document.dispatchEvent(ev);
    } catch (e) {}
  }
  doc.addEventListener("pointermove", function (e) {
    if (!stageFrame) {
      if (fallbackApi) fallbackApi.pointer(e.clientX / window.innerWidth * 2 - 1, e.clientY / window.innerHeight * 2 - 1);
      return;
    }
    pointerPoint = [e.clientX, e.clientY];
    if (!pointerFrame) pointerFrame = window.requestAnimationFrame(flushPointer);
  }, { passive: true });

  doc.addEventListener("keydown", function (e) {
    if (!fallbackApi || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Enter" && !e.shiftKey) {
      fallbackApi.glitch(0.45, 260);
      setTimeout(function () { fallbackApi.grant(); }, 900);
    } else if (e.key.length === 1) {
      fallbackApi.pulse();
    }
  }, true);

  /* the ribbon is composed around the window centre while the chat column is
     not (the sidebar takes the left edge), so the canvas slides by the
     difference and keeps the sculpture centred on the conversation */
  setInterval(function () { if (centreCol()) syncShift(); }, 2500);

  /* while the window itself is being resized the track must snap, not
     glide: flag the root for the length of the resize burst */
  try {
    w.addEventListener("resize", function () {
      try { doc.documentElement.setAttribute("data-rl-resize", ""); } catch (e) {}
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        resizeTimer = 0;
        try { doc.documentElement.removeAttribute("data-rl-resize"); } catch (e) {}
      }, 240);
      queueShift();
    }, { passive: true });
  } catch (e) {}

  var busyTimer = 0, busyOn = false;
  function watchBusy() {
    var busy = !!doc.querySelector('[class*="runningIcon"],[class*="runningText"],[data-running="true"]');
    if (busy === busyOn) return;
    busyOn = busy;
    var api = stageApi();
    /* setState replaces both flags at once, so hand back the night flag too */
    if (api) { try { api.setState({ verify: busy ? 1 : 0, denied: darkOn ? 1 : 0 }); } catch (e) {} }
    if (stage && stage.verify) stage.verify(busy);
  }
  /* --- hot reload --------------------------------------------------------- */
  var STAMP = null, reloadArmed = false, toastEl = null;

  function toast(msg) {
    if (toastEl || !doc.body) return;
    toastEl = doc.createElement("div");
    toastEl.className = "rl-toast";
    toastEl.textContent = msg;
    toastEl.addEventListener("click", function () { location.reload(); });
    doc.body.appendChild(toastEl);
  }

  function clearToast() {
    if (!toastEl) return;
    try { toastEl.remove(); } catch (e) {}
    toastEl = null;
  }

  /* the streaming marker is the animated whale next to the composer; the
     plain 'running*' class names also exist on idle chrome, and matching
     those held the reload back forever, so require a visible animated one */
  function pageBusy() {
    var el = doc.querySelector('[class*="runningWhaleAnimated"],[data-running="true"]');
    if (!el) return false;
    var r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && el.offsetParent !== null;
  }

  /* a focused-but-empty composer is fine to reload through; only real draft
     text holds the reload back, so live editing keeps working while chatting */
  function drafting() {
    var a = doc.activeElement;
    if (!a || a === doc.body) return false;
    if (!(a.tagName === "TEXTAREA" || a.tagName === "INPUT" || a.isContentEditable)) return false;
    var t = String(a.value != null ? a.value : (a.innerText || a.textContent || ""));
    return t.replace(/\s+/g, "").length > 0;
  }

  function pageQuiet() { return !pageBusy() && !drafting(); }

  /* last time the user touched the page, so an update can still land while
     some idle bit of chrome keeps reporting itself as busy */
  var lastInput = Date.now();
  function noteInput() { lastInput = Date.now(); }
  function idleFor(ms) { return Date.now() - lastInput > ms; }
  try {
    doc.addEventListener("keydown", noteInput, true);
    doc.addEventListener("pointerdown", noteInput, true);
    doc.addEventListener("input", noteInput, true);
  } catch (e) {}

  window.__rlTheme.reload = function () { location.reload(); };

  /* the packaged shell registers no reload accelerator; give the page one back */
  try {
    w.addEventListener("keydown", function (e) {
      var k = String(e.key || "");
      /* ctrl+shift+d is the keyboard twin of the title-bar toggle */
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === "d" || k === "D")) {
        e.preventDefault();
        darkOn = !darkOn;
        try { localStorage.setItem(DARK_KEY, darkOn ? "1" : "0"); } catch (err) {}
        syncDark(true);
        return;
      }
      var combo = (e.ctrlKey || e.metaKey) && (k === "r" || k === "R");
      if (!combo && k !== "F5") return;
      if (e.altKey || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      location.reload();
    }, true);
  } catch (e) {}

  function pollStamp() {
    fetch("/dsh-rhine/version?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
      return r.ok ? r.json() : null;
    }).then(function (v) {
      if (!v || !v.stamp) return;
      if (STAMP === null) { STAMP = v.stamp; return; }
      /* a newer stamp always starts a fresh watch: an earlier attempt may
         have run out of retries while the page was busy */
      if (v.stamp === STAMP) return;
      STAMP = v.stamp;
      reloadArmed = true;
      var tries = 0;
      var kick = function () {
        tries++;
        /* quiet is the polite test; idle is the guarantee: after 45s without a
           keystroke or a click, a stale page is worse than a surprise reload */
        if (tries > 1 && (pageQuiet() || (tries > 40 && !drafting() && idleFor(45000)))) { clearToast(); location.reload(); return; }
        if (tries === 1) toast("THEME UPDATED — CLICK TO RELOAD");
        setTimeout(kick, tries < 60 ? 700 : 4000);
      };
      setTimeout(kick, 500);
    }).catch(function () {});
  }

  setTimeout(function () {
    pollStamp();
    setInterval(pollStamp, 2500);
  }, 4000);

  /* the host app leaves a stray text node reading "undefined" under <body>,
     which sits in flow and shows as a corner label: drop it on sight */
  function pruneStrays() {
    try {
      var b = doc.body;
      if (!b) return;
      for (var i = b.childNodes.length - 1; i >= 0; i--) {
        var n = b.childNodes[i];
        if (n.nodeType === 3 && String(n.nodeValue || "").trim().toLowerCase() === "undefined") b.removeChild(n);
      }
    } catch (e) {}
  }
  setTimeout(pruneStrays, 3000);
  setTimeout(pruneStrays, 9000);
  try {
    var watch = new MutationObserver(function () {
      forcePaper();
      pruneStrays();
      if (busyTimer) return;
      busyTimer = setTimeout(function () { busyTimer = 0; watchBusy(); }, 350);
    });
    watch.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-ds-dark-theme"] });
  } catch (e) {}

})();
