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
