"use client";
import { FAMILIES, emoLang, familyById, wordById, wordsOfFamily } from "@/lib/emotions";
import { publishedArt, type ArtText, type EmotionArt } from "@/lib/emotionArt";
import { todayStr } from "@/lib/clientTime";
import { useState } from "react";
import { Button, Chip, ChipRow } from "@achievee/ui";
import { useI18n } from "./I18n";

type Props = { onWrite?: (id: string) => void };

/**
 * Browse the emotion words one family at a time, each with a one-line description.
 * Every word opens a page of its own; hand-drawn words (two a week, see emotionArt.ts) also lead the tab
 * and show their drawing on that page.
 */
export default function EmotionDictionary({ onWrite }: Props) {
  const { t, locale } = useI18n();
  const lang = emoLang(locale);
  const art = publishedArt(todayStr());
  const drawn = new Map(art.map((a) => [a.id, a]));
  const [fam, setFam] = useState(FAMILIES[0].id);
  const [open, setOpen] = useState<string | null>(null);
  const f = FAMILIES.find((x) => x.id === fam) ?? FAMILIES[0];
  const show = (id: string) => { setOpen(id); window.scrollTo({ top: 0 }); };
  const word = open ? wordById(open) : undefined;

  if (word) return <WordPage id={word.id} art={drawn.get(word.id)} list={art} onBack={() => setOpen(null)} onOpen={show} onWrite={onWrite} />;

  const [first, second, ...past] = art;
  return (
    <div className="emodict">
      <p className="muted emodict-intro">{t("emo.dictIntro")}</p>
      {first && (
        <section className="art-new" aria-label={t("art.new")}>
          <div className="art-head"><h3>{t("art.new")}</h3><small>{t("art.cadence")}</small></div>
          <div className="art-cards">
            {[first, second].filter((a): a is EmotionArt => !!a).map((a) => <ArtCard key={a.id} art={a} onOpen={show} />)}
          </div>
          {past.length > 0 && (
            <div className="art-past">
              <span>{t("art.past")}</span>
              <div className="art-thumbs">
                {past.map((a) => (
                  <button key={a.id} type="button" className="art-thumb" onClick={() => show(a.id)} aria-label={wordById(a.id)?.[lang][0]}>
                    <img className="art-img" src={a.src} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
      <ChipRow scroll className="emodict-chips" role="group" aria-label={t("emo.dictTab")}>
        {FAMILIES.map((x) => <Chip key={x.id} selected={x.id === fam} onClick={() => setFam(x.id)}>{x[lang]}</Chip>)}
      </ChipRow>
      <section className="emodict-fam" aria-label={f[lang]}>
        <dl>
          {wordsOfFamily(f.id).map((w) => {
            const a = drawn.get(w.id);
            return (
              <div key={w.id} className={a ? "drawn" : undefined}>
                <dt><button type="button" className="emodict-open" onClick={() => { setFam(w.family); show(w.id); }}>{w[lang][0]}</button></dt>
                <dd>{w[lang][1]}</dd>
                {a && <span className="art-mini"><img className="art-img" src={a.src} alt="" loading="lazy" /></span>}
              </div>
            );
          })}
        </dl>
      </section>
    </div>
  );
}

const pick = (x: ArtText | undefined, lang: string) => x?.[lang as keyof ArtText];

/** A drawing on the dictionary's front: the picture, its word and meaning, and the question. */
function ArtCard({ art, onOpen }: { art: EmotionArt; onOpen: (id: string) => void }) {
  const { fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const w = wordById(art.id)!;
  const q = pick(art.question, lang);
  return (
    <button type="button" className="art-card" onClick={() => onOpen(art.id)}>
      <img className="art-img" src={art.src} alt="" loading="lazy" />
      <span className="art-txt">
        <small>{familyById(w.family)?.[lang]}</small>
        <b>{w[lang][0]}</b>
        <span className="art-mean">{w[lang][1]}</span>
        {q && <span className="art-q">{q}</span>}
        <small className="art-date">{fmt.monthDay(art.date)}</small>
      </span>
    </button>
  );
}

/**
 * One word: its meaning, close words, and a way into today's diary. A drawn word adds the picture large,
 * how it differs from its close words, a question, and "next drawing"; any other word steps to the next word in its family.
 */
function WordPage({ id, art, list, onBack, onOpen, onWrite }: { id: string; art?: EmotionArt; list: readonly EmotionArt[]; onBack: () => void; onOpen: (id: string) => void; onWrite?: (id: string) => void }) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const w = wordById(id)!;
  const drawnNear = (art?.near ?? []).map((n) => ({ w: wordById(n.id), text: pick(n.text, lang) })).filter((n) => n.w && n.text);
  const near = drawnNear.length ? drawnNear : (w.near ?? []).map((n) => wordById(n)).filter((x) => !!x).map((x) => ({ w: x, text: x[lang][1] }));
  const caption = pick(art?.caption, lang), q = pick(art?.question, lang), comfort = pick(art?.comfort, lang);
  const at = list.findIndex((a) => a.id === id);
  const fam = wordsOfFamily(w.family), fi = fam.findIndex((x) => x.id === id);
  // a drawn word steps to the one drawn before (after the oldest, back to the newest); any other word to the next in its family
  const next = art && list.length > 1 ? wordById(list[(at + 1) % list.length].id) : !art && fam.length > 1 ? fam[(fi + 1) % fam.length] : undefined;
  return (
    <div className="art-page">
      <button type="button" className="art-back" onClick={onBack}>‹ {t("emo.dictTab")}</button>
      <article className={art ? "art-body" : "art-body plain"}>
        {art && (
          <figure>
            <img className="art-img" src={art.src} alt={caption ?? w[lang][0]} />
            {caption && <figcaption>{caption}</figcaption>}
          </figure>
        )}
        <div className="art-text">
          <small className="art-fam">{familyById(w.family)?.[lang]}</small>
          <h2>{w[lang][0]}</h2>
          <p className="art-meaning">{w[lang][1]}</p>
          {near.length > 0 && (
            <>
              <h4>{t(drawnNear.length ? "art.near" : "word.near")}</h4>
              <dl className="art-near">
                {near.map((n) => <div key={n.w!.id}><dt>{n.w![lang][0]}</dt><dd>{n.text}</dd></div>)}
              </dl>
            </>
          )}
          {q && <p className="art-question">{q}</p>}
          {comfort && <p className="art-comfort">{comfort}</p>}
          <div className="art-acts">
            {onWrite && <Button variant="primary" type="button" onClick={() => onWrite(id)}>{t("art.write")}</Button>}
            {next && <Button type="button" onClick={() => onOpen(next.id)}>{t(art ? "art.next" : "word.next", { w: next[lang][0] })}</Button>}
          </div>
          {art && <p className="art-drawn">{t("art.drawn", { d: fmt.monthDay(art.date) })}</p>}
        </div>
      </article>
    </div>
  );
}
