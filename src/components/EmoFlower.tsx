/** A feeling's colour and the logo's flower in it, shared by "My emotions" and the weekly review. */
/** one soft colour per family: warm for the light ones, cool for the heavy ones */
export const TONE: Record<string, string> = {
  joy: "var(--c2)", calm: "var(--c3)", warm: "var(--c1)", moved: "var(--c4)", surprise: "var(--c2)",
  sad: "var(--c6)", hurt: "var(--c6)", lonely: "var(--c6)", weary: "var(--c6)",
  anx: "var(--c5)", mixed: "var(--c5)", envy: "var(--c5)", shame: "var(--c4)", anger: "var(--c1)",
};
/** the same tones, deep enough to read as text on a light background */
export const INK: Record<string, string> = { "var(--c1)": "#c8582f", "var(--c2)": "#a8730c", "var(--c3)": "#23885a", "var(--c4)": "#c83a78", "var(--c5)": "#7a55d4", "var(--c6)": "#3567d0" };
export const tone = (fam?: string | null) => (fam && TONE[fam]) || "var(--c5)";
export const css = (v: string) => ({ ["--tone" as string]: v, ["--tone-ink" as string]: INK[v] ?? "inherit" });
export const PETALS = [0, 1, 2, 3, 4, 5].map((i) => [22 + 11 * Math.cos((i * Math.PI) / 3), 22 + 11 * Math.sin((i * Math.PI) / 3)]);

/** The logo's flower in one feeling's colour; an outline when there is no feeling that day. */
export function Flower({ fam, size = 28 }: { fam: string | null; size?: number }) {
  return (
    <svg className={fam ? "emo-fl" : "emo-fl none"} style={fam ? css(tone(fam)) : undefined} width={size} height={size} viewBox="0 0 44 44" aria-hidden>
      {PETALS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="7.5" />)}<circle cx="22" cy="22" r="11" />
    </svg>
  );
}
