(() => {
  document.querySelectorAll('.hero-carousel').forEach(carousel => {
    const slides = [...carousel.querySelectorAll('[data-hero-slide]')];
    const dots = [...carousel.querySelectorAll('[data-hero-dot]')];
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let current = 0;
    let timer;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchActive = false;
    let suppressClickUntil = 0;

    function show(index) {
      current = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => { slide.hidden = i !== current; });
      dots.forEach((dot, i) => dot.setAttribute('aria-current', String(i === current)));
      const nextImage = slides[(current + 1) % slides.length]?.querySelector('img');
      if (nextImage) nextImage.loading = 'eager';
    }
    function pause() { clearInterval(timer); timer = undefined; }
    function play() {
      pause();
      if (!reduceMotion.matches && !document.hidden && !carousel.contains(document.activeElement)) timer = setInterval(() => show(current + 1), 6500);
    }

    carousel.querySelector('[data-hero-previous]').addEventListener('click', () => { show(current - 1); play(); });
    carousel.querySelector('[data-hero-next]').addEventListener('click', () => { show(current + 1); play(); });
    dots.forEach((dot, i) => dot.addEventListener('click', () => { show(i); play(); }));
    carousel.addEventListener('mouseenter', pause);
    carousel.addEventListener('mouseleave', play);
    carousel.addEventListener('focusin', pause);
    carousel.addEventListener('focusout', event => { if (!carousel.contains(event.relatedTarget)) play(); });
    carousel.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft') { event.preventDefault(); show(current - 1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); show(current + 1); }
    });

    // Suporte a deslizar com os dedos (touch swipe) em celulares e tablets
    carousel.addEventListener('touchstart', event => {
      if (event.touches.length !== 1) return;
      touchStartX = event.touches[0].clientX;
      touchStartY = event.touches[0].clientY;
      touchActive = true;
      pause();
    }, { passive: true });
    carousel.addEventListener('touchend', event => {
      if (!touchActive || !event.changedTouches.length) return;
      touchActive = false;
      const dx = event.changedTouches[0].clientX - touchStartX;
      const dy = event.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
        suppressClickUntil = Date.now() + 350;
        show(dx < 0 ? current + 1 : current - 1);
      }
      play();
    }, { passive: true });
    carousel.addEventListener('touchcancel', () => { touchActive = false; play(); }, { passive: true });
    carousel.addEventListener('click', event => {
      if (Date.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);

    document.addEventListener('visibilitychange', () => document.hidden ? pause() : play());
    reduceMotion.addEventListener('change', play);
    show(0);
    play();
  });
})();
