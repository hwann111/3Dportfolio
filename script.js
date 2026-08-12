// Simple interactions — intentionally dependency-free for GitHub Pages.
document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener('click', e => {
    const target = document.querySelector(link.getAttribute('href'));
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth' });
  });
});

// If assets/hero.mp4 exists, automatically replace the placeholder.
// This lets you drop a video into /assets without editing HTML.
(async () => {
  const src = 'assets/hero.mp4';
  try {
    const res = await fetch(src, { method: 'HEAD' });
    if (!res.ok) return;
    const media = document.querySelector('.hero-media');
    const placeholder = media.querySelector('.hero-placeholder');
    if (!media.querySelector('video')) {
      const video = document.createElement('video');
      video.autoplay = true;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('aria-label', 'Unreal Engine cinematic');
      video.innerHTML = `<source src="${src}" type="video/mp4">`;
      media.insertBefore(video, media.firstChild);
      if (placeholder) placeholder.remove();
      video.play().catch(() => {});
    }
  } catch (_) {}
})();
