import type { Locale } from "./i18n";

// Routines (rt). Merged into the main dictionary in i18n.ts.
const en = {
  "rt.head": "Routines", "rt.hintShort": "They go in by themselves on their days", "rt.add": "Add routine", "rt.new": "New routine", "rt.edit": "Edit routine",
  "rt.title": "Name", "rt.titlePh": "e.g. English, Gym, One song a day",
  "rt.days": "Days", "rt.time": "Time", "rt.noTime": "No set time", "rt.setTime": "At a set time",
  "rt.start": "Starts", "rt.end": "Ends", "rt.endless": "No end", "rt.endOn": "On a date",
  "rt.toCal": "Goes on the calendar {d}, {t}", "rt.toTodo": "Goes into the day's to-dos {d}",
  "rt.every": "every day", "rt.weekdays": "weekdays", "rt.weekend": "weekends",
  "rt.calTag": "Calendar", "rt.todoTag": "To-dos", "rt.since": "from {d}", "rt.untilD": "until {d}",
  "rt.left": "{n} days left", "rt.lastDay": "ends today", "rt.tomorrow": "ends tomorrow", "rt.over": "ended",
  "rt.mark": "Routine", "rt.delAsk": "Stop this routine?",
  "rt.delDetail": "What it put in from today on and you haven't touched goes. Past days stay as they are.",
  "rt.fail": "Couldn't save it. Please try again in a moment.", "rt.pickDay": "Pick at least one day.", "rt.endBefore": "The end is before the start.",
  "rt.save": "Save", "rt.cancel": "Cancel", "rt.delete": "Stop routine", "rt.toRoutine": "Make it a routine",
  "rt.empty": "No routines yet. Add something you do on set days.", "rt.changeNote": "Changes apply from today. Past days stay as they are.",
};
type K = keyof typeof en;

const ko: Record<K, string> = {
  "rt.head": "루틴", "rt.hintShort": "그 요일이 되면 알아서 들어가요", "rt.add": "루틴 추가", "rt.new": "새 루틴", "rt.edit": "루틴 고치기",
  "rt.title": "이름", "rt.titlePh": "예: 영어, 헬스, 1일 1플리",
  "rt.days": "요일", "rt.time": "시간", "rt.noTime": "안 정함", "rt.setTime": "정함",
  "rt.start": "시작", "rt.end": "끝", "rt.endless": "끝 없음", "rt.endOn": "날짜 정하기",
  "rt.toCal": "{d} {t}에 달력에 들어가요", "rt.toTodo": "{d} 그날 할 일에 들어가요",
  "rt.every": "매일", "rt.weekdays": "평일", "rt.weekend": "주말",
  "rt.calTag": "달력에", "rt.todoTag": "할 일에", "rt.since": "{d}부터", "rt.untilD": "{d}까지",
  "rt.left": "{n}일 남았어요", "rt.lastDay": "오늘까지", "rt.tomorrow": "내일까지", "rt.over": "끝났어요",
  "rt.mark": "루틴", "rt.delAsk": "이 루틴을 그만할까요?",
  "rt.delDetail": "오늘부터 들어간 것 중 손대지 않은 건 지워져요. 지난 날은 그대로 남아요.",
  "rt.fail": "저장하지 못했어요. 잠시 뒤에 다시 해 주세요.", "rt.pickDay": "요일을 하나 이상 골라 주세요.", "rt.endBefore": "끝나는 날이 시작보다 앞이에요.",
  "rt.save": "저장", "rt.cancel": "취소", "rt.delete": "루틴 그만하기", "rt.toRoutine": "루틴으로 바꾸기",
  "rt.empty": "아직 루틴이 없어요. 정해진 요일에 하는 일을 넣어 보세요.", "rt.changeNote": "바꾼 건 오늘부터 들어가요. 지난 날은 그대로 남아요.",
};

const ja: Record<K, string> = {
  "rt.head": "ルーティン", "rt.hintShort": "その曜日になると自動で入ります", "rt.add": "ルーティンを追加", "rt.new": "新しいルーティン", "rt.edit": "ルーティンを直す",
  "rt.title": "名前", "rt.titlePh": "例：英語、ジム、1日1曲",
  "rt.days": "曜日", "rt.time": "時間", "rt.noTime": "決めない", "rt.setTime": "決める",
  "rt.start": "開始", "rt.end": "終わり", "rt.endless": "終わりなし", "rt.endOn": "日付を決める",
  "rt.toCal": "{d} {t}にカレンダーに入ります", "rt.toTodo": "{d} その日のやることに入ります",
  "rt.every": "毎日", "rt.weekdays": "平日", "rt.weekend": "週末",
  "rt.calTag": "カレンダー", "rt.todoTag": "やること", "rt.since": "{d}から", "rt.untilD": "{d}まで",
  "rt.left": "あと{n}日", "rt.lastDay": "今日まで", "rt.tomorrow": "明日まで", "rt.over": "終わりました",
  "rt.mark": "ルーティン", "rt.delAsk": "このルーティンをやめますか？",
  "rt.delDetail": "今日から入った分のうち、手をつけていないものは消えます。過ぎた日はそのまま残ります。",
  "rt.fail": "保存できませんでした。少ししてからもう一度お試しください。", "rt.pickDay": "曜日を1つ以上選んでください。", "rt.endBefore": "終わりが開始より前です。",
  "rt.save": "保存", "rt.cancel": "キャンセル", "rt.delete": "ルーティンをやめる", "rt.toRoutine": "ルーティンにする",
  "rt.empty": "まだルーティンがありません。決まった曜日にすることを入れてみましょう。", "rt.changeNote": "変更は今日から入ります。過ぎた日はそのまま残ります。",
};

const es: Record<K, string> = {
  "rt.head": "Rutinas", "rt.hintShort": "Se añaden solas en sus días", "rt.add": "Añadir rutina", "rt.new": "Nueva rutina", "rt.edit": "Editar rutina",
  "rt.title": "Nombre", "rt.titlePh": "p. ej. Inglés, Gimnasio, Una canción al día",
  "rt.days": "Días", "rt.time": "Hora", "rt.noTime": "Sin hora", "rt.setTime": "A una hora",
  "rt.start": "Empieza", "rt.end": "Termina", "rt.endless": "Sin fin", "rt.endOn": "En una fecha",
  "rt.toCal": "Va al calendario {d}, {t}", "rt.toTodo": "Va a las tareas del día {d}",
  "rt.every": "todos los días", "rt.weekdays": "entre semana", "rt.weekend": "fines de semana",
  "rt.calTag": "Calendario", "rt.todoTag": "Tareas", "rt.since": "desde el {d}", "rt.untilD": "hasta el {d}",
  "rt.left": "Quedan {n} días", "rt.lastDay": "termina hoy", "rt.tomorrow": "termina mañana", "rt.over": "terminó",
  "rt.mark": "Rutina", "rt.delAsk": "¿Dejar esta rutina?",
  "rt.delDetail": "Lo que añadió desde hoy y no has tocado se borra. Los días pasados se quedan como están.",
  "rt.fail": "No se pudo guardar. Inténtalo de nuevo en un momento.", "rt.pickDay": "Elige al menos un día.", "rt.endBefore": "El final es antes del inicio.",
  "rt.save": "Guardar", "rt.cancel": "Cancelar", "rt.delete": "Dejar la rutina", "rt.toRoutine": "Convertir en rutina",
  "rt.empty": "Aún no hay rutinas. Añade algo que haces en días fijos.", "rt.changeNote": "Los cambios cuentan desde hoy. Los días pasados se quedan como están.",
};

const zh: Record<K, string> = {
  "rt.head": "例行", "rt.hintShort": "到了那幾天會自己放進去", "rt.add": "新增例行", "rt.new": "新例行", "rt.edit": "修改例行",
  "rt.title": "名稱", "rt.titlePh": "例如：英文、健身、一天一首歌",
  "rt.days": "星期", "rt.time": "時間", "rt.noTime": "不定", "rt.setTime": "固定",
  "rt.start": "開始", "rt.end": "結束", "rt.endless": "不結束", "rt.endOn": "指定日期",
  "rt.toCal": "{d} {t} 會放進行事曆", "rt.toTodo": "{d} 會放進當天的待辦",
  "rt.every": "每天", "rt.weekdays": "平日", "rt.weekend": "週末",
  "rt.calTag": "行事曆", "rt.todoTag": "待辦", "rt.since": "{d}起", "rt.untilD": "到{d}",
  "rt.left": "還有 {n} 天", "rt.lastDay": "到今天", "rt.tomorrow": "到明天", "rt.over": "已結束",
  "rt.mark": "例行", "rt.delAsk": "停止這個例行嗎？",
  "rt.delDetail": "從今天起放進去、還沒動過的會刪掉。過去的日子保持原樣。",
  "rt.fail": "沒能儲存，請稍後再試。", "rt.pickDay": "請至少選一天。", "rt.endBefore": "結束日在開始日之前。",
  "rt.save": "儲存", "rt.cancel": "取消", "rt.delete": "停止例行", "rt.toRoutine": "改成例行",
  "rt.empty": "還沒有例行。放進固定幾天要做的事吧。", "rt.changeNote": "修改從今天起生效，過去的日子保持原樣。",
};

export type RoutineKey = K;
export const ROUTINE: Record<Locale, Record<K, string>> = { en, ko, ja, es, zh };
