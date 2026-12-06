"use client";
import { FAMILIES, emoLang, wordsOfFamily } from "@/lib/emotions";
import { useState } from "react";
import { Chip, ChipRow } from "@achievee/ui";
import { useI18n } from "./I18n";

/** Browse the emotion words one family at a time (chips pick the family), each with a one-line description. Credits the research that inspired it. */
export default function EmotionDictionary() {
  const { t, locale } = useI18n();
  const lang = emoLang(locale);
  const [fam, setFam] = useState(FAMILIES[0].id);
  const f = FAMILIES.find((x) => x.id === fam) ?? FAMILIES[0];
  return (
    <div className="emodict">
      <p className="muted emodict-intro">{t("emo.dictIntro")}</p>
      <ChipRow scroll className="emodict-chips" role="group" aria-label={t("emo.dictTab")}>
        {FAMILIES.map((x) => <Chip key={x.id} selected={x.id === fam} onClick={() => setFam(x.id)}>{x[lang]}</Chip>)}
      </ChipRow>
      <section className="emodict-fam" aria-label={f[lang]}>
        <dl>
          {wordsOfFamily(f.id).map((w) => (
            <div key={w.id}><dt>{w[lang][0]}</dt><dd>{w[lang][1]}</dd></div>
          ))}
        </dl>
      </section>

      <section className="emodict-src">
        <h3>{t("emo.sourceTitle")}</h3>
        <p>{t("emo.sourceBody")}</p>
        <ul>
          <li>
            Jung, Y., Shin, H., &amp; Bergen, B. K. (2026). <i>EVOKE: Emotion Vocabulary Of Korean and English</i>.{" "}
            <a href="https://arxiv.org/abs/2602.10414" target="_blank" rel="noreferrer">arXiv:2602.10414</a>
          </li>
          <li>
            Park, I. J., &amp; Min, K. H. (2005). 한국어 감정단어의 목록 작성과 차원 탐색 [Making a list of Korean emotion terms and exploring dimensions of emotion]. <i>Korean Journal of Social and Personality Psychology, 19</i>(1), 109–129.{" "}
            <a href="https://accesson.kr/ksppa/assets/pdf/14556/journal-19-1-109.pdf" target="_blank" rel="noreferrer">PDF</a>
          </li>
          <li>
            Bradley, M. M., &amp; Lang, P. J. (1999). <i>Affective norms for English words (ANEW): Instruction manual and affective ratings</i>. Technical Report C-1, The Center for Research in Psychophysiology, University of Florida.{" "}
            <a href="https://pdodds.w3.uvm.edu/teaching/courses/2009-08UVM-300/docs/others/everything/bradley1999a.pdf" target="_blank" rel="noreferrer">PDF</a>
          </li>
          <li>
            EVOKE dataset (CC BY-NC 4.0):{" "}
            <a href="https://github.com/yoonwonj/EVOKE" target="_blank" rel="noreferrer">github.com/yoonwonj/EVOKE</a>
          </li>
        </ul>
      </section>
    </div>
  );
}
