import type { Locale } from "./i18n";

// The stats dashboard (st). Merged into the main dictionary in i18n.ts.
const en = {
  "hl.cal": "Days you moved in {m}", "hl.calSub": "Darker means longer", "hl.today": "{k} today", "hl.left": "{v} to go", "hl.full": "Goal reached", "hl.metWeek": "{k} goal met this week", "hl.trend": "{m} over time", "hl.vsLast": "{d} since last reading", "hl.first": "First reading", "hl.add": "Add reading", "hl.weekSub": "Goal {n} a week",
  "st.glance": "{m} at a glance", "st.vsPrev": "Compared with last month", "st.prev": "Last month {v}",
  "st.trend": "{x} over time", "st.g.day": "Day", "st.g.week": "Week", "st.g.month": "Month",
  "st.prevAvg": "Last month", "st.prevAvg2": "avg {v}",
  "st.avg.day": "Per day", "st.avg.week": "Per week", "st.avg.month": "Per month",
  "st.best.day": "Best day", "st.best.week": "Best week", "st.best.month": "Best month", "st.rate": "To-dos done", "st.sofar": "So far",
  "st.weekOf": "Week of {d}", "st.chartEmpty": "Nothing recorded yet.",
  "st.days": "Day by day", "st.daysSub": "Share of to-dos done", "st.less": "Less", "st.more": "More",
  "st.wd": "By weekday", "st.wdSub": "This month", "st.avg": "Average", "st.wdBest": "{d} is when you got the most done.",
  "st.money": "Money over 6 months", "st.income": "Income", "st.saveRate": "Saved {p}%", "st.avgRate": "Average saving rate",
  "st.wasteSince": "Unneeded spending vs {n} months ago", "st.down": "{m} less", "st.up": "{m} more", "st.same": "About the same", "st.fixedAvg": "Average fixed costs",
  "st.goalLine": "Goal {n} a week",
  "st.feel": "Feelings in {m}", "st.feelSub": "Picked in the diary, {n} days", "st.most": "Most often", "st.times": "{n}×", "st.others": "Other feelings",
  "st.feelNone": "Feelings you pick in this month's diary gather here.",
  "st.words": "Words you picked most", "st.top": "Top {n}",
  "st.withIt": "Days with it", "st.otherDays": "Other days", "st.ctxEx": "{f} and exercise", "st.ctxWs": "{f} and unneeded spending",
  "st.mile.todos": "Past {n} to-dos done.", "st.mile.goals": "{n} goals reached.", "st.mile.workouts": "Workout number {n}.", "st.mile.diary": "Your diary is past day {n}.", "st.mile.words": "{n} feeling words now.", "st.mile.saved": "",
};
type K = keyof typeof en;

const ko: Record<K, string> = {
  "hl.cal": "{m}에 운동한 날", "hl.calSub": "오래 할수록 진해요", "hl.today": "오늘 {k}", "hl.left": "{v} 남았어요", "hl.full": "목표를 채웠어요", "hl.metWeek": "이번 주 {k} 목표 채운 날", "hl.trend": "{m} 추이", "hl.vsLast": "지난 기록보다 {d}", "hl.first": "첫 기록", "hl.add": "기록 추가", "hl.weekSub": "목표 주 {n}회",
  "st.glance": "{m} 한눈에", "st.vsPrev": "지난달과 비교", "st.prev": "지난달 {v}",
  "st.trend": "{x} 추이", "st.g.day": "일", "st.g.week": "주", "st.g.month": "월",
  "st.prevAvg": "지난달", "st.prevAvg2": "평균 {v}",
  "st.avg.day": "하루 평균", "st.avg.week": "주 평균", "st.avg.month": "월 평균",
  "st.best.day": "가장 많았던 날", "st.best.week": "가장 많았던 주", "st.best.month": "가장 많았던 달", "st.rate": "할 일 달성률", "st.sofar": "지금까지",
  "st.weekOf": "{d} 주", "st.chartEmpty": "아직 기록이 없어요.",
  "st.days": "하루하루", "st.daysSub": "할 일을 끝낸 비율", "st.less": "적음", "st.more": "많음",
  "st.wd": "요일별 달성률", "st.wdSub": "이번 달", "st.avg": "평균", "st.wdBest": "{d}에 가장 많이 해냈어요.",
  "st.money": "6개월 돈의 흐름", "st.income": "수입", "st.saveRate": "저축 {p}%", "st.avgRate": "평균 저축률",
  "st.wasteSince": "불필요한 지출, {n}개월 전보다", "st.down": "{m} 줄었어요", "st.up": "{m} 늘었어요", "st.same": "비슷해요", "st.fixedAvg": "고정비 평균",
  "st.goalLine": "목표 주 {n}회",
  "st.feel": "{m}의 마음", "st.feelSub": "일기에 고른 감정, {n}일", "st.most": "가장 자주", "st.times": "{n}번", "st.others": "그 밖의 마음",
  "st.feelNone": "이번 달 일기에 감정을 고르면 여기에 모여요.",
  "st.words": "자주 고른 감정 단어", "st.top": "TOP {n}",
  "st.withIt": "그 마음이 있던 날", "st.otherDays": "그 밖의 날", "st.ctxEx": "‘{f}’ 마음과 운동한 날", "st.ctxWs": "‘{f}’ 마음과 불필요한 지출",
  "st.mile.todos": "할 일은 {n}개를 넘었어요.", "st.mile.goals": "목표는 {n}개째예요.", "st.mile.workouts": "운동은 {n}번째예요.", "st.mile.diary": "일기는 {n}일째를 넘겼어요.", "st.mile.words": "감정 단어는 {n}개가 됐어요.", "st.mile.saved": "",
};

const ja: Record<K, string> = {
  "hl.cal": "{m}に運動した日", "hl.calSub": "長いほど濃くなります", "hl.today": "今日の{k}", "hl.left": "あと{v}", "hl.full": "目標達成", "hl.metWeek": "今週{k}の目標を満たした日", "hl.trend": "{m}の推移", "hl.vsLast": "前回より{d}", "hl.first": "初回の記録", "hl.add": "記録を追加", "hl.weekSub": "目標 週{n}回",
  "st.glance": "{m}をひと目で", "st.vsPrev": "先月と比べて", "st.prev": "先月 {v}",
  "st.trend": "{x}の推移", "st.g.day": "日", "st.g.week": "週", "st.g.month": "月",
  "st.prevAvg": "先月", "st.prevAvg2": "平均 {v}",
  "st.avg.day": "1日平均", "st.avg.week": "週平均", "st.avg.month": "月平均",
  "st.best.day": "いちばん多かった日", "st.best.week": "いちばん多かった週", "st.best.month": "いちばん多かった月", "st.rate": "やることの達成率", "st.sofar": "これまで",
  "st.weekOf": "{d}の週", "st.chartEmpty": "まだ記録がありません。",
  "st.days": "一日ずつ", "st.daysSub": "やることを終えた割合", "st.less": "少ない", "st.more": "多い",
  "st.wd": "曜日別の達成率", "st.wdSub": "今月", "st.avg": "平均", "st.wdBest": "{d}にいちばん多くできました。",
  "st.money": "6か月のお金の流れ", "st.income": "収入", "st.saveRate": "貯蓄 {p}%", "st.avgRate": "平均貯蓄率",
  "st.wasteSince": "不要な支出、{n}か月前と比べて", "st.down": "{m}減りました", "st.up": "{m}増えました", "st.same": "ほぼ同じです", "st.fixedAvg": "固定費の平均",
  "st.goalLine": "目標 週{n}回",
  "st.feel": "{m}の気持ち", "st.feelSub": "日記で選んだ感情、{n}日", "st.most": "いちばん多い", "st.times": "{n}回", "st.others": "その他の気持ち",
  "st.feelNone": "今月の日記で感情を選ぶと、ここに集まります。",
  "st.words": "よく選んだ感情の言葉", "st.top": "TOP {n}",
  "st.withIt": "その気持ちがあった日", "st.otherDays": "それ以外の日", "st.ctxEx": "「{f}」と運動した日", "st.ctxWs": "「{f}」と不要な支出",
  "st.mile.todos": "やることは{n}個を超えました。", "st.mile.goals": "目標は{n}個目です。", "st.mile.workouts": "運動は{n}回目です。", "st.mile.diary": "日記は{n}日目を超えました。", "st.mile.words": "感情の言葉は{n}個になりました。", "st.mile.saved": "",
};

const es: Record<K, string> = {
  "hl.cal": "Días con ejercicio en {m}", "hl.calSub": "Más oscuro, más tiempo", "hl.today": "{k} hoy", "hl.left": "Faltan {v}", "hl.full": "Objetivo cumplido", "hl.metWeek": "Días con el objetivo de {k} esta semana", "hl.trend": "{m} en el tiempo", "hl.vsLast": "{d} desde la última", "hl.first": "Primera medición", "hl.add": "Añadir medición", "hl.weekSub": "Objetivo {n} por semana",
  "st.glance": "{m} de un vistazo", "st.vsPrev": "Comparado con el mes pasado", "st.prev": "Mes pasado {v}",
  "st.trend": "{x} en el tiempo", "st.g.day": "Día", "st.g.week": "Semana", "st.g.month": "Mes",
  "st.prevAvg": "Mes pasado", "st.prevAvg2": "media {v}",
  "st.avg.day": "Por día", "st.avg.week": "Por semana", "st.avg.month": "Por mes",
  "st.best.day": "Mejor día", "st.best.week": "Mejor semana", "st.best.month": "Mejor mes", "st.rate": "Tareas hechas", "st.sofar": "Hasta ahora",
  "st.weekOf": "Semana del {d}", "st.chartEmpty": "Aún no hay registros.",
  "st.days": "Día a día", "st.daysSub": "Parte de tareas hechas", "st.less": "Menos", "st.more": "Más",
  "st.wd": "Por día de la semana", "st.wdSub": "Este mes", "st.avg": "Media", "st.wdBest": "El {d} es cuando más hiciste.",
  "st.money": "Dinero en 6 meses", "st.income": "Ingresos", "st.saveRate": "Ahorro {p}%", "st.avgRate": "Tasa de ahorro media",
  "st.wasteSince": "Gasto innecesario frente a hace {n} meses", "st.down": "{m} menos", "st.up": "{m} más", "st.same": "Más o menos igual", "st.fixedAvg": "Gastos fijos medios",
  "st.goalLine": "Meta {n} por semana",
  "st.feel": "Emociones de {m}", "st.feelSub": "Elegidas en el diario, {n} días", "st.most": "Más frecuente", "st.times": "{n} veces", "st.others": "Otras emociones",
  "st.feelNone": "Las emociones que elijas en el diario este mes se reúnen aquí.",
  "st.words": "Palabras que más elegiste", "st.top": "Top {n}",
  "st.withIt": "Días con ella", "st.otherDays": "Otros días", "st.ctxEx": "{f} y ejercicio", "st.ctxWs": "{f} y gasto innecesario",
  "st.mile.todos": "Más de {n} tareas hechas.", "st.mile.goals": "{n} metas logradas.", "st.mile.workouts": "Entrenamiento n.º {n}.", "st.mile.diary": "Tu diario pasó el día {n}.", "st.mile.words": "Ya son {n} palabras de emociones.", "st.mile.saved": "",
};

const zh: Record<K, string> = {
  "hl.cal": "{m}運動的日子", "hl.calSub": "越久顏色越深", "hl.today": "今天的{k}", "hl.left": "還差{v}", "hl.full": "已達標", "hl.metWeek": "本週{k}達標的日子", "hl.trend": "{m}走勢", "hl.vsLast": "比上次{d}", "hl.first": "第一筆記錄", "hl.add": "新增記錄", "hl.weekSub": "目標每週{n}次",
  "st.glance": "{m}一覽", "st.vsPrev": "與上個月相比", "st.prev": "上個月 {v}",
  "st.trend": "{x}趨勢", "st.g.day": "日", "st.g.week": "週", "st.g.month": "月",
  "st.prevAvg": "上個月", "st.prevAvg2": "平均 {v}",
  "st.avg.day": "每日平均", "st.avg.week": "每週平均", "st.avg.month": "每月平均",
  "st.best.day": "最多的一天", "st.best.week": "最多的一週", "st.best.month": "最多的一個月", "st.rate": "待辦完成率", "st.sofar": "至今",
  "st.weekOf": "{d}那週", "st.chartEmpty": "還沒有紀錄。",
  "st.days": "一天一天", "st.daysSub": "完成待辦的比例", "st.less": "少", "st.more": "多",
  "st.wd": "各星期的完成率", "st.wdSub": "本月", "st.avg": "平均", "st.wdBest": "{d}完成得最多。",
  "st.money": "6 個月的金錢流向", "st.income": "收入", "st.saveRate": "存下 {p}%", "st.avgRate": "平均儲蓄率",
  "st.wasteSince": "不必要支出，與 {n} 個月前相比", "st.down": "少了 {m}", "st.up": "多了 {m}", "st.same": "差不多", "st.fixedAvg": "固定支出平均",
  "st.goalLine": "目標 每週 {n} 次",
  "st.feel": "{m}的心情", "st.feelSub": "日記中選的情緒，{n} 天", "st.most": "最常出現", "st.times": "{n} 次", "st.others": "其他心情",
  "st.feelNone": "在本月日記中選擇情緒，就會集中在這裡。",
  "st.words": "最常選的情緒詞", "st.top": "TOP {n}",
  "st.withIt": "有這份心情的日子", "st.otherDays": "其他日子", "st.ctxEx": "「{f}」與運動的日子", "st.ctxWs": "「{f}」與不必要支出",
  "st.mile.todos": "待辦已超過 {n} 件。", "st.mile.goals": "已達成 {n} 個目標。", "st.mile.workouts": "這是第 {n} 次運動。", "st.mile.diary": "日記已超過第 {n} 天。", "st.mile.words": "情緒詞已有 {n} 個。", "st.mile.saved": "",
};

export type StatsKey = K;
export const STATS: Record<Locale, Record<K, string>> = { en, ko, ja, es, zh };
