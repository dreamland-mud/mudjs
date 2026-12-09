/**
 * Bring el into view by scrolling only its nearest vertical scroll box.
 * Element.scrollIntoView also scrolls every scrollable ancestor: on a phone
 * that includes the swipe pager, so recentering the map on each step dragged
 * the player from the terminal page onto the map page.
 */
function scrollBox(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

export function scrollWithin(el: HTMLElement | null | undefined, center: boolean): void {
  if (!el) return;
  const box = scrollBox(el);
  if (!box) return;
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  if (center) {
    box.scrollTop += r.top + r.height / 2 - (b.top + b.height / 2);
    box.scrollLeft += r.left + r.width / 2 - (b.left + b.width / 2);
  } else if (r.top < b.top) {
    box.scrollTop += r.top - b.top;
  } else if (r.bottom > b.bottom) {
    box.scrollTop += r.bottom - b.bottom;
  }
}
