(() => {
  const splash = document.querySelector(".boot-splash");
  const root = document.querySelector("#root");
  const face = splash?.querySelector(".boot-logo-mascot");
  const eye = splash?.querySelector(".boot-logo-eye");
  const mouth = splash?.querySelector(".boot-logo-mouth");
  const star = splash?.querySelector(".boot-logo-star");
  if (!splash || !root || !face || !eye || !mouth || !star) return;

  const startedAt = performance.now();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const scale = Number.parseFloat(splash.dataset.logoSize || "64") / 100;
  const poses = [
    { x: -15, y: 0, r: -7, sx: -5, sy: 1 }, { x: 15, y: 0, r: 7, sx: 5, sy: -1 },
    { x: -4, y: -13, r: -3, sx: -2, sy: -4 }, { x: 5, y: 13, r: 4, sx: 2, sy: 4 },
    { x: -11, y: -9, r: -8, sx: -4, sy: -2 }, { x: 11, y: 9, r: 8, sx: 4, sy: 2 },
  ];
  const neutral = { x: 0, y: 0, r: 0, sx: 0, sy: 0 };
  const random = (min, max) => min + Math.random() * (max - min);
  const transform = (pose, sx = 1, sy = 1) =>
    `translate(${pose.x * scale}px, ${pose.y * scale}px) rotate(${pose.r}deg) skew(${pose.sx}deg, ${pose.sy}deg) scale(${sx}, ${sy})`;
  let current = { ...neutral };
  let disposed = false;
  let dismissed = false;
  const animations = new Set();
  const timers = new Set();
  const canAnimate = () => !disposed && !document.hidden && !reduceMotion.matches;

  const sleep = (duration) => new Promise((resolve) => {
    const timer = window.setTimeout(() => { timers.delete(timer); resolve(); }, duration);
    timers.add(timer);
  });

  const animate = async (element, frames, options) => {
    if (!canAnimate()) return;
    const animation = element.animate(frames, options);
    animations.add(animation);
    try { await animation.finished; } catch { /* Visibility change or teardown cancelled it. */ }
    finally { animations.delete(animation); animation.cancel(); }
  };

  const glance = async (target, fast = false) => {
    if (!canAnimate()) return;
    const start = { ...current };
    const delta = Object.fromEntries(Object.keys(start).map((key) => [key, target[key] - start[key]]));
    const anticipation = Object.fromEntries(Object.keys(start).map((key) => [key, start[key] - delta[key] * 0.13]));
    const overshoot = Object.fromEntries(Object.keys(start).map((key) => [key, target[key] + delta[key] * 0.12]));
    const rebound = Object.fromEntries(Object.keys(start).map((key) => [key, target[key] - delta[key] * 0.025]));
    await animate(face, [
      { transform: transform(start), offset: 0, easing: "ease-out" },
      { transform: transform(anticipation, 0.97, 1.015), offset: 0.14, easing: "cubic-bezier(.55,0,.9,.45)" },
      { transform: transform(overshoot, 1.025, 0.985), offset: 0.67, easing: "cubic-bezier(.15,.85,.3,1)" },
      { transform: transform(rebound), offset: 0.86, easing: "ease-out" },
      { transform: transform(target), offset: 1 },
    ], { duration: fast ? 480 : 760, fill: "forwards" });
    if (!canAnimate()) return;
    current = { ...target };
    face.style.transform = transform(target);
  };

  const loop = async (delay, action) => {
    while (!disposed) {
      await sleep(random(delay[0], delay[1]));
      if (canAnimate()) await action();
    }
  };
  const blink = () => animate(eye, [
    { transform: "scaleY(1)", offset: 0 }, { transform: "scaleY(.06)", offset: .48 }, { transform: "scaleY(1)", offset: 1 },
  ], { duration: 175, easing: "ease-in-out" });
  const spin = () => animate(star, [
    { transform: "rotate(0deg)" }, { transform: "rotate(380deg)", offset: .83 }, { transform: "rotate(360deg)" },
  ], { duration: 590, easing: "cubic-bezier(.2,.8,.2,1)" });
  const glanceLoop = () => loop([2800, 4600], async () => {
    const smile = Math.random() < 0.38;
    mouth.textContent = smile ? "⌣" : "_";
    await glance(poses[Math.floor(Math.random() * poses.length)]);
    if (!canAnimate()) return;
    await sleep(random(400, 1300));
    if (canAnimate()) await glance(neutral, true);
    mouth.textContent = "_";
  });
  const blinkLoop = () => loop([2700, 5000], async () => {
    await blink();
    if (Math.random() < .22 && canAnimate()) { await sleep(160); if (canAnimate()) await blink(); }
  });
  const spinLoop = () => loop([3600, 6500], spin);

  const dismiss = async () => {
    if (dismissed || !root.childElementCount) return;
    dismissed = true;
    await sleep(Math.max(0, 1800 - (performance.now() - startedAt)));
    if (!splash.isConnected) return;
    splash.classList.add("is-ready");
    await sleep(320);
    teardown();
    splash.remove();
  };
  const observer = new MutationObserver(() => { void dismiss(); });
  observer.observe(root, { childList: true });

  const reset = () => {
    animations.forEach((animation) => animation.cancel());
    animations.clear(); current = { ...neutral }; face.style.transform = transform(neutral);
    eye.style.transform = "scaleY(1)"; mouth.textContent = "_"; star.style.transform = "rotate(0deg)";
  };
  const onVisibility = () => { if (document.hidden) reset(); };
  const onMotionPreference = () => { if (reduceMotion.matches) reset(); };
  function teardown() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    animations.forEach((animation) => animation.cancel()); animations.clear();
    timers.forEach((timer) => clearTimeout(timer)); timers.clear();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", teardown);
    reduceMotion.removeEventListener("change", onMotionPreference);
  }
  document.addEventListener("visibilitychange", onVisibility);
  reduceMotion.addEventListener("change", onMotionPreference);
  window.addEventListener("pagehide", teardown, { once: true });
  // Give the splash a visible glance while the app starts, then keep the
  // original randomized idle behavior for as long as the loading screen lasts.
  if (canAnimate()) void glance(poses[Math.floor(Math.random() * poses.length)]);
  void glanceLoop(); void blinkLoop(); void spinLoop();
})();
