/**
 * Interactive 8-slide carousel for Tho's identification photos.
 * Uses native scroll-snap, clickable thumbnails, prev/next buttons,
 * keyboard arrows, and prefers-reduced-motion-safe auto-advance.
 */
(function (global) {
  function init() {
    const root = document.getElementById("tho-carousel");
    const track = document.getElementById("carousel-track");
    const prevBtn = document.getElementById("carousel-prev");
    const nextBtn = document.getElementById("carousel-next");
    const counterText = document.getElementById("carousel-counter-text");

    if (!root || !track) return;

    const slides = Array.from(track.querySelectorAll(".carousel-slide"));
    const thumbs = Array.from(root.querySelectorAll(".carousel-thumb"));
    const total = slides.length;
    if (!total) return;

    let current = 0;
    let timer = null;
    let paused = false;

    const prefersReducedMotion = () =>
      Boolean(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);

    function syncUI(index) {
      current = ((index % total) + total) % total;
      if (counterText) {
        counterText.textContent = `${current + 1} / ${total}`;
      }
      thumbs.forEach((btn, idx) => {
        const active = idx === current;
        btn.classList.toggle("is-active", active);
        if (active) {
          btn.setAttribute("aria-current", "true");
        } else {
          btn.removeAttribute("aria-current");
        }
      });
    }

    function goTo(index, instant) {
      const targetIndex = ((index % total) + total) % total;
      const slideWidth = track.clientWidth;
      if (slideWidth > 0) {
        track.scrollTo({
          left: slideWidth * targetIndex,
          behavior: instant || prefersReducedMotion() ? "auto" : "smooth",
        });
      }
      syncUI(targetIndex);
    }

    function stopAuto() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }

    function startAuto() {
      stopAuto();
      if (paused || prefersReducedMotion() || document.hidden) return;
      timer = setInterval(() => {
        if (!paused && !document.hidden) {
          goTo(current + 1);
        }
      }, 5500);
    }

    prevBtn?.addEventListener("click", () => {
      paused = true;
      goTo(current - 1);
    });

    nextBtn?.addEventListener("click", () => {
      paused = true;
      goTo(current + 1);
    });

    thumbs.forEach((btn) => {
      btn.addEventListener("click", () => {
        paused = true;
        const idx = parseInt(btn.dataset.slide || "0", 10);
        if (!Number.isNaN(idx)) {
          goTo(idx);
        }
      });
    });

    let scrollTick = null;
    track.addEventListener(
      "scroll",
      () => {
        if (scrollTick) clearTimeout(scrollTick);
        scrollTick = setTimeout(() => {
          const w = track.clientWidth;
          if (w > 0) {
            const idx = Math.round(track.scrollLeft / w);
            if (idx !== current && idx >= 0 && idx < total) {
              syncUI(idx);
            }
          }
        }, 70);
      },
      { passive: true }
    );

    root.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") {
        paused = true;
        goTo(current - 1);
      } else if (e.key === "ArrowRight") {
        paused = true;
        goTo(current + 1);
      }
    });

    root.addEventListener("mouseenter", () => {
      paused = true;
      stopAuto();
    });

    root.addEventListener(
      "touchstart",
      () => {
        paused = true;
        stopAuto();
      },
      { passive: true }
    );

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stopAuto();
      } else if (!paused) {
        startAuto();
      }
    });

    syncUI(0);
    startAuto();
  }

  global.ThoCarousel = { init };
})(window);
