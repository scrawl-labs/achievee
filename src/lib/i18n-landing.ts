import type { Locale } from "./i18n";
import { ZH_LAND } from "./i18n-zh";

// Landing page copy. Merged into the main dictionary in i18n.ts.
// h: the hero (feelings), ai: the one-line log, st: the monthly view; the rest are single lines.
const en = {
  "land.nav.login": "Sign in",
  "land.h.title": "Get to know how you really feel",
  "land.h.sub": "Pick the words that fit today from {n} feelings. Not sure what to call it? A few questions narrow it down, or AI reads your diary and suggests some.",
  "land.h.words": "Close to today",
  "land.ai.t": "Write one line,\nwe sort the rest",
  "land.ai.d": "Type it the way you would say it. AI splits it into spending, workouts and events, and you check it before it is saved.",
  "land.ai.say": "Burrito for lunch $12, gym for an hour, dentist tomorrow at 3",
  "land.ai.lunch": "Burrito",
  "land.ai.amt": "$12",
  "land.ai.dentist": "Dentist",
  "land.ai.when": "Tomorrow 3:00 PM",
  "land.st.t": "A month later,\nyou can see what grew",
  "land.st.d": "Each day you get things done, a flower blooms. You also see what went up since last month and which feelings came by most. No scores, no streaks.",
  "land.st.fams": "Feelings that came by most",
  "land.also": "To-dos, calendar, budget and workouts live here too.",
  "land.trust": "Your diary and notes are stored encrypted and never used for ads or AI training. You can delete everything with one button, any time.",
  "land.end": "Start with how you feel today",
};
type K = keyof typeof en;

const ko: Record<K, string> = {
  "land.nav.login": "로그인",
  "land.h.title": "오늘 진짜 기분을 알아가요",
  "land.h.sub": "감정 단어 {n}개 중에 오늘 마음에 맞는 말을 골라 적어요. 뭐라고 해야 할지 모르겠으면 몇 가지 질문으로 좁혀 가거나, 일기를 읽고 어울리는 단어를 골라줘요.",
  "land.h.words": "오늘과 가까운 말",
  "land.ai.t": "한 줄 쓰면,\n기록은 알아서",
  "land.ai.d": "생각나는 대로 적으면 AI가 지출, 운동, 일정으로 나눠 담아요. 확인하고 저장만 하면 돼요.",
  "land.ai.say": "점심 김치찌개 9000원, 헬스 1시간 했고 내일 3시 치과",
  "land.ai.lunch": "김치찌개",
  "land.ai.amt": "₩9,000",
  "land.ai.dentist": "치과",
  "land.ai.when": "내일 15:00",
  "land.st.t": "한 달이 지나면\n쌓인 게 보여요",
  "land.st.d": "할 일을 끝낸 날마다 꽃이 피어요. 지난달보다 무엇이 늘었는지, 어떤 마음이 자주 찾아왔는지도 보여줘요. 점수도 연속 기록도 없어요.",
  "land.st.fams": "자주 찾아온 마음",
  "land.also": "할 일, 캘린더, 가계부, 운동 기록도 한곳에 있어요.",
  "land.trust": "일기와 메모는 암호화해서 보관하고, 광고나 AI 학습에 쓰지 않아요. 언제든 버튼 하나로 전부 지울 수 있어요.",
  "land.end": "오늘 기분부터 적어 볼까요?",
};

const ja: Record<K, string> = {
  "land.nav.login": "ログイン",
  "land.h.title": "今日のほんとうの気持ちを知っていく",
  "land.h.sub": "{n}の感情語から、今日の気持ちに合う言葉を選んで書きます。何と言えばいいか分からないときは、いくつかの質問で絞り込んだり、日記を読んで合う言葉を提案したりします。",
  "land.h.words": "今日に近い言葉",
  "land.ai.t": "一行書けば、\n記録はおまかせ",
  "land.ai.d": "思いついたまま書けば、AIが支出、運動、予定に分けます。確認して保存するだけです。",
  "land.ai.say": "お昼ラーメン1200円、ジム1時間、明日15時に歯医者",
  "land.ai.lunch": "ラーメン",
  "land.ai.amt": "¥1,200",
  "land.ai.dentist": "歯医者",
  "land.ai.when": "明日 15:00",
  "land.st.t": "ひと月たつと、\n積み重ねが見えてくる",
  "land.st.d": "やることを終えた日には花が咲きます。先月より何が増えたか、どんな気持ちがよく訪れたかも見せます。点数も連続記録もありません。",
  "land.st.fams": "よく訪れた気持ち",
  "land.also": "ToDo、カレンダー、家計簿、運動の記録も一か所にあります。",
  "land.trust": "日記やメモは暗号化して保管し、広告やAIの学習には使いません。いつでもボタンひとつで全部消せます。",
  "land.end": "今日の気持ちから書いてみませんか？",
};

const es: Record<K, string> = {
  "land.nav.login": "Iniciar sesión",
  "land.h.title": "Descubre cómo te sientes de verdad",
  "land.h.sub": "Elige entre {n} palabras las que encajan con tu día. ¿No sabes cómo llamarlo? Unas preguntas lo acotan, o la IA lee tu diario y te sugiere algunas.",
  "land.h.words": "Cerca de tu día",
  "land.ai.t": "Escribe una línea,\nnosotros la ordenamos",
  "land.ai.d": "Escríbelo como lo dirías. La IA lo separa en gastos, ejercicio y eventos, y tú lo revisas antes de guardar.",
  "land.ai.say": "Comida 12 €, gimnasio una hora, dentista mañana a las 3",
  "land.ai.lunch": "Comida",
  "land.ai.amt": "12 €",
  "land.ai.dentist": "Dentista",
  "land.ai.when": "Mañana 15:00",
  "land.st.t": "Al cabo de un mes,\nves lo que creció",
  "land.st.d": "Cada día que terminas tareas, florece una flor. También ves qué aumentó desde el mes pasado y qué emociones vinieron más. Sin puntuaciones ni rachas.",
  "land.st.fams": "Las emociones más frecuentes",
  "land.also": "Tareas, calendario, presupuesto y ejercicio también están aquí.",
  "land.trust": "Tu diario y tus notas se guardan cifrados y nunca se usan para anuncios ni para entrenar IA. Puedes borrarlo todo con un botón cuando quieras.",
  "land.end": "Empieza por cómo te sientes hoy",
};

export type LandKey = K;
export const LAND: Record<Locale, Record<K, string>> = { en, ko, ja, es, zh: ZH_LAND };
