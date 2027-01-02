// How much of the next tape's own crowd and tuning plays before its song (owner, Dec 29): longer than the 12 s of Dec 28
// and varied, so changes don't keep time like a metronome. Between LEAD_MIN and LEAD_MAX, most around 15-18 s (the mean of
// two even draws). It's the head of the song's own track, so any tease in the tuning is for the song that's coming; the old
// song still stops at its applause, so its tuning (teasing what followed it that night) stays out.
// Fixed per file (a hash of its address), so the player, the early fetches and a queue rebuilt later all agree.
export const LEAD_MIN = 12, LEAD_MAX = 28; // owner, Jan 2: "a bit more crowd before and after" (was 10-25)
export function leadFor(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const a = (h >>> 0) / 2 ** 32;
  const b = (Math.imul(h ^ 0x9e3779b9, 2246822507) >>> 0) / 2 ** 32;
  return Math.round((LEAD_MIN + (LEAD_MAX - LEAD_MIN) * (a + b) / 2) * 2) / 2;
}
