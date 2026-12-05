// Printing can leave the document scrolled to the top after the browser's print
// dialog closes (the print stylesheet changes layout, then the screen layout is
// restored without the previous offset). Remember the reader's position and put
// it back once the browser reports that printing has finished.
let saved: { x: number; y: number } | null = null;
let listening = false;

function restore() {
  const position = saved;
  saved = null;
  if (position) window.scrollTo(position.x, position.y);
}

function onAfterPrint() {
  listening = false;
  window.removeEventListener("afterprint", onAfterPrint);
  // The dialog can leave focus/scroll in a transient state; restore on the next
  // frame and once more after that frame settles.
  window.requestAnimationFrame(() => {
    restore();
    window.requestAnimationFrame(restore);
  });
}

/** Open the print dialog without losing the current scroll position. */
export function printPreservingScroll() {
  if (typeof window === "undefined") return;
  saved = { x: window.scrollX, y: window.scrollY };
  if (!listening) {
    window.addEventListener("afterprint", onAfterPrint);
    listening = true;
  }
  window.print();
}
