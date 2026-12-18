/** Soft, friendly colours for name initials — the same name always gets the same colour. */
const AVATAR_TONES = [
  "bg-white border border-nv-200 text-ink/70",
  "bg-white border border-nv-200 text-ink/70",
  "bg-white border border-nv-200 text-ink/70",
  "bg-white border border-nv-200 text-ink/70",
  "bg-white border border-nv-200 text-ink/70",
  "bg-white border border-nv-200 text-ink/70",
];

export const avatarTone = (name: string) =>
  AVATAR_TONES[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_TONES.length];

/** "Cocoa Processing Co. (CPC)" → "CP" */
export const initialsOf = (name: string) =>
  name
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter(w => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join("") || "?";

/** Drops the bracketed brand note: "Wilmar Africa Ltd (Frytol)" → "Wilmar Africa Ltd" */
export const shortName = (name: string) => name.replace(/\s*\(.*?\)\s*/g, " ").trim();

/**
 * The name a shop owner actually says, without the legal tail:
 * "Cocoa Processing Co. (CPC)" → "Cocoa Processing", "Unilever Ghana PLC" → "Unilever Ghana".
 * Only for tight places like the home screen; lists and papers keep the full name.
 */
export const tradingName = (name: string) => {
  const short = shortName(name);
  const trimmed = short.replace(/[\s,]+(?:co|company|ltd|limited|plc|inc)\.?$/i, "").trim();
  return trimmed.length >= 3 ? trimmed : short;
};
