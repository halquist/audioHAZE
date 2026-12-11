// A band of light that slides across foil which was painted once, for browsers too
// slow to repaint it (Firefox for Android). The band only moves, so the browser can
// do that by itself; it is cut to the shape of what was painted.

const TRAVEL = 1000; // the animation's length; its time stands for the position

export function addSheen(item) {
  item.view.toBlob((blob) => {
    if (!blob || !item.view.isConnected || item.sheen) return;
    const url = URL.createObjectURL(blob);
    const holder = document.createElement('div');
    holder.className = 'foilSheen';
    holder.setAttribute('aria-hidden', 'true');
    holder.style.maskImage = `url("${url}")`;
    const band = holder.appendChild(document.createElement('div'));
    item.el.appendChild(holder);
    // moved through an animation, which leaves the DOM (and its observers) alone
    const slide = band.animate(
      [{ transform: 'translateX(-33%)' }, { transform: 'translateX(33%)' }],
      { duration: TRAVEL, fill: 'both' },
    );
    slide.pause();
    item.sheen = { holder, url, slide, at: -1 };
  });
}

/** Put the band where this viewing angle has it. */
export function moveSheen(item, tilt, showing) {
  const { sheen } = item;
  if (!sheen) return;
  // off screen it is taken away altogether, so the browser has less to composite
  if (sheen.holder.hidden === showing) sheen.holder.hidden = !showing;
  if (!showing) return;
  const at = Math.min(1, Math.max(0, 0.5 + tilt.x * 1.1 - tilt.y * 0.9));
  if (Math.abs(at - sheen.at) < 0.004) return;
  sheen.at = at;
  sheen.slide.currentTime = at * TRAVEL;
}

export function removeSheen(item) {
  if (!item.sheen) return;
  item.sheen.holder.remove();
  URL.revokeObjectURL(item.sheen.url);
  item.sheen = null;
}
