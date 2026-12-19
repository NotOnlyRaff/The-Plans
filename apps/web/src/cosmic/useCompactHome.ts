import { useSyncExternalStore } from "react";

/** Telefono, finestra affiancata o bassa: la sfera è troppo piccola per spiegare, il perché passa nella scheda in basso. */
const query = "(max-width: 1000px), (max-height: 620px)";

function subscribe(notify: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export function useCompactHome() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
