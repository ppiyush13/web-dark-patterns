/* Progressive enhancement only. Every flow must work without this file:
   the server owns state, this just makes it feel like a real product. */

export function toast(message, sub = "") {
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `<div>${message}</div>${sub ? `<div class="sub">${sub}</div>` : ""}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

export function countdown(el, deadline) {
  if (!el) return;
  const tick = () => {
    const left = Math.max(0, deadline - Date.now());
    if (left === 0) { el.textContent = "0:00"; return; }
    const m = Math.floor(left / 60_000);
    const s = Math.floor((left % 60_000) / 1000);
    el.textContent = `${m}:${String(s).padStart(2, "0")}`;
    requestAnimationFrame(() => setTimeout(tick, 1000));
  };
  tick();
}

export function revealOnScroll(root = document) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.dataset.seen = "1"; io.unobserve(e.target); }
  }, { rootMargin: "40px" });
  root.querySelectorAll("[data-reveal]").forEach((n) => io.observe(n));
}

document.addEventListener("DOMContentLoaded", () => {
  revealOnScroll();
  for (const el of document.querySelectorAll("[data-countdown-to]")) {
    countdown(el, Number(el.dataset.countdownTo));
  }
  // Confirm dialogs for destructive links: href + data-confirm
  for (const a of document.querySelectorAll("[data-confirm]")) {
    a.addEventListener("click", (e) => {
      if (!confirm(a.dataset.confirm)) e.preventDefault();
    });
  }
});

window.UI = { toast, countdown };
