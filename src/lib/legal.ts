import type { Locale } from "./i18n";
import { PRIVACY_ZH } from "./legal-zh";

export type LegalDoc = { title: string; updated: string; sections: { h: string; p: string[] }[] };

export const PRIVACY_UPDATED = "2026-12-08";
const GOOGLE_POLICY = "https://developers.google.com/terms/api-services-user-data-policy";

/** {contact} is replaced with NEXT_PUBLIC_CONTACT_EMAIL. */
export const PRIVACY: Record<Locale, LegalDoc> = {
  zh: PRIVACY_ZH,
  en: {
    title: "Privacy Policy", updated: "Last updated",
    sections: [
      { h: "What Achievee is", p: ["Achievee shows your Google Calendar events and Google Tasks as daily progress, and lets you keep a diary and track spending."] },
      { h: "Data we access from Google", p: [
        "With your consent, Achievee reads (read-only) your Google Calendar events and calendar list, and your Google Tasks. We also receive your Google account ID, email address and name to sign you in.",
        "We never create, edit or delete anything in your Google account.",
        "Google Calendar and Google Tasks data is fetched on demand to draw your screens. It is not stored in our database.",
      ] },
      { h: "Data we store", p: [
        "Only what you type into Achievee: diary entries (with mood), your own calendar events (title, time), to-dos, day and week goals, and your expenses (category, amount, memo), income, savings or investments (amount, memo) exercise (type, minutes, memo), daily water and protein totals and body measurements (weight, body fat, muscle mass), linked to your Google account ID. Diary text, weekly reviews, event titles, to-dos, goals and all memos and body measurements are encrypted at rest. If you turn on the 9 pm reminder, we also store that device's notification address, your time zone and language so we can send it; turning it off, or deleting your data, removes them.",
        "Your language choice is saved in a cookie on your device. Sign-in uses a session cookie.",
        "Optional: if you connect GitHub, Jira or Notion, we store the access token you provide, encrypted, only to read the titles, links and counts of your activity (such as pull requests, reviews, issues, commit counts, and Notion page titles) when you open a screen. We never read or keep the content of your Notion pages, and that work data is not stored. Disconnecting deletes the token.",
      ] },
      { h: "How we use data", p: [
        "Solely to provide Achievee's features to you: showing your progress, statistics, diary and spending. We do not use your data for advertising, do not sell it, and do not use it to train AI models.",
        "Achievee's use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements (" + GOOGLE_POLICY + ").",
      ] },
      { h: "How we protect your data", p: [
        "Data in transit is protected with HTTPS (TLS). Diary text, expense and income memos, weekly review text and the access tokens of connected tools are encrypted at rest with AES-256-GCM before they are saved. The encryption key is a server secret kept outside the database.",
        "Your Google access token lives only inside your signed-in session (an encrypted, HTTP-only cookie) and is used on our server to call Google. It is never exposed to scripts in your browser and never saved in our database.",
        "Every database request is limited to your own account ID, access to production systems is restricted to the developer, and Achievee requests read-only Google permissions only.",
      ] },
      { h: "Sharing", p: [
        "We do not share your data with third parties, except infrastructure providers that process it for us: Vercel (hosting) and Neon (database). If you use “Quick log”, the sentence you type is sent to Anthropic (Claude) only to be read into records; Anthropic does not use it to train its models. Likewise, if you tap “Want Mallow to read it?” in your diary, that day's diary text is sent to Anthropic only to suggest emotion words, and is not used for training. When you open Mallow's monthly letter, that month's counts (such as to-dos finished and diary days) and the emotion words you picked are sent to Anthropic to write it, without your diary text; the letter is kept with your data. Humans do not read your data unless you ask for support, it is required by law, or it is needed to protect security.",
      ] },
      { h: "Retention and deletion", p: [
        "You can delete everything we store about you at any time with “Delete my data” inside the app. You can also revoke Achievee's access at https://myaccount.google.com/permissions. Without access, no Google data is read.",
      ] },
      { h: "Contact", p: ["Questions or requests: {contact}"] },
    ],
  },
  ko: {
    title: "개인정보처리방침", updated: "최종 수정일",
    sections: [
      { h: "Achievee란", p: ["Achievee는 Google Calendar 일정과 Google Tasks를 하루하루의 성취로 보여주고, 일기와 지출을 기록할 수 있는 서비스입니다."] },
      { h: "Google에서 가져오는 정보", p: [
        "동의하신 경우에 한해 Google Calendar의 일정과 캘린더 목록, Google Tasks를 읽기 전용으로 가져옵니다. 로그인을 위해 Google 계정 ID, 이메일 주소, 이름도 받습니다.",
        "Google 계정의 어떤 정보도 생성, 수정, 삭제하지 않습니다.",
        "Google Calendar와 Google Tasks 정보는 화면을 그릴 때마다 가져오며, 저희 데이터베이스에 저장하지 않습니다.",
      ] },
      { h: "저장하는 정보", p: [
        "이용자가 Achievee에 직접 입력한 일기(기분 포함), 내가 만든 캘린더 일정(제목, 시간), 할 일, 하루·주간 목표, 지출(카테고리, 금액, 메모), 수입·저축·투자(금액, 메모), 운동(종류, 시간, 메모), 하루 물·단백질 섭취량, 신체 수치(체중, 체지방률, 근육량)만 Google 계정 ID와 연결해 저장합니다. 일기 본문, 주간 회고, 일정 제목, 할 일, 목표, 모든 메모와 신체 수치는 암호화해서 보관합니다. 밤 9시 알림을 켜면 알림을 보내기 위해 그 기기의 알림 주소, 시간대, 언어도 저장하며, 알림을 끄거나 데이터를 삭제하면 함께 지워집니다.",
        "언어 설정은 이용자 기기의 쿠키에 저장되고, 로그인 유지에는 세션 쿠키를 사용합니다.",
        "선택 사항: GitHub, Jira, Notion을 연동하면, 화면을 열 때 활동(PR, 리뷰, 이슈, 커밋 개수, Notion 페이지 제목 등)의 제목·링크·개수를 읽기 위해서만 이용자가 입력한 액세스 토큰을 암호화해 저장합니다. Notion 페이지 본문은 읽거나 보관하지 않으며, 그렇게 읽은 업무 정보는 저장하지 않습니다. 연동을 해제하면 토큰이 삭제됩니다.",
      ] },
      { h: "이용 목적", p: [
        "진행 상황, 통계, 일기, 지출을 보여주는 등 Achievee의 기능을 제공하는 목적으로만 사용합니다. 광고에 쓰지 않고, 판매하지 않으며, AI 모델 학습에도 사용하지 않습니다.",
        "Achievee가 Google API로 받은 정보를 사용하고 다른 곳으로 전달하는 방식은 Limited Use 요건을 포함한 Google API 서비스 사용자 데이터 정책을 준수합니다 (" + GOOGLE_POLICY + ").",
      ] },
      { h: "정보 보호 조치", p: [
        "전송 중인 정보는 HTTPS(TLS)로 보호합니다. 일기 본문, 지출·수입 메모, 주간 회고 내용, 연동한 도구의 액세스 토큰은 저장하기 전에 AES-256-GCM으로 암호화합니다. 암호화 키는 데이터베이스와 분리된 서버 비밀값으로 보관합니다.",
        "Google 액세스 토큰은 로그인 세션(암호화된 HTTP-only 쿠키) 안에만 있으며, 저희 서버가 Google을 호출할 때만 사용합니다. 브라우저의 스크립트에 노출되지 않고 데이터베이스에도 저장하지 않습니다.",
        "모든 데이터베이스 요청은 이용자 본인의 계정 ID로 제한되고, 운영 시스템 접근은 개발자 본인으로 제한하며, Achievee는 읽기 전용 Google 권한만 요청합니다.",
      ] },
      { h: "제3자 제공", p: [
        "이용자의 정보를 제3자에게 제공하지 않습니다. 다만 저희를 대신해 정보를 처리하는 인프라 업체인 Vercel(호스팅)과 Neon(데이터베이스)을 이용합니다. ‘빠른 기록’을 쓰면, 적은 문장은 기록으로 바꾸기 위해서만 Anthropic(Claude)에 보내지며 Anthropic은 이를 모델 학습에 쓰지 않습니다. 마찬가지로 일기에서 ‘멜로가 읽어 볼까?’를 누르면, 그날 일기 글이 감정 단어를 제안하기 위해서만 Anthropic에 보내지며 학습에 쓰이지 않습니다. 멜로의 월말 편지를 열면, 그달의 기록 개수(끝낸 할 일, 일기 쓴 날 등)와 고른 감정 단어가 편지를 쓰기 위해 Anthropic에 보내지며 일기 글은 보내지 않습니다. 편지는 이용자의 데이터와 함께 보관됩니다. 이용자가 지원을 요청하거나, 법령상 필요하거나, 보안 보호에 필요한 경우를 제외하고 사람이 이용자의 정보를 열람하지 않습니다.",
      ] },
      { h: "보관 및 삭제", p: [
        "앱 안의 “내 데이터 삭제”로 저희가 저장한 모든 정보를 언제든 삭제할 수 있습니다. https://myaccount.google.com/permissions 에서 Achievee의 접근 권한을 취소할 수도 있으며, 권한이 없으면 Google 정보를 읽지 않습니다.",
      ] },
      { h: "문의", p: ["문의 및 요청: {contact}"] },
    ],
  },
  ja: {
    title: "プライバシーポリシー", updated: "最終更新日",
    sections: [
      { h: "Achievee について", p: ["Achievee は、Google Calendar の予定と Google Tasks を毎日の達成状況として表示し、日記や支出を記録できるサービスです。"] },
      { h: "Google から取得する情報", p: [
        "ご同意いただいた場合に限り、Google Calendar の予定とカレンダー一覧、Google Tasks を読み取り専用で取得します。ログインのため、Google アカウント ID、メールアドレス、氏名も受け取ります。",
        "Google アカウント内の情報を作成・編集・削除することはありません。",
        "Google Calendar と Google Tasks の情報は画面表示のたびに取得し、当社のデータベースには保存しません。",
      ] },
      { h: "保存する情報", p: [
        "ユーザーが Achievee に入力した日記（気分を含む）、自分で作成したカレンダーの予定（タイトル、時間）、ToDo、日・週の目標、支出（カテゴリ、金額、メモ）、収入・貯蓄・投資（金額、メモ）、運動（種類、時間、メモ）、1日の水分・たんぱく質の合計、身体の数値（体重、体脂肪率、筋肉量）のみを Google アカウント ID と紐付けて保存します。日記本文、週間レビュー、予定のタイトル、ToDo、目標、すべてのメモと身体の数値は暗号化して保管します。夜9時のリマインダーをオンにすると、送信のためにその端末の通知先、タイムゾーン、言語も保存し、オフにするかデータを削除すると一緒に消去されます。",
        "言語設定はお使いの端末の Cookie に保存され、ログイン状態の維持にはセッション Cookie を使用します。",
        "任意: GitHub、Jira、Notion を連携した場合、画面を開いたときに活動（PR、レビュー、課題、コミット数、Notion のページタイトルなど）のタイトル・リンク・件数を読み取る目的に限り、入力されたアクセストークンを暗号化して保存します。Notion のページ内容は読み取らず保管もせず、読み取った作業情報は保存しません。連携を解除するとトークンは削除されます。",
      ] },
      { h: "利用目的", p: [
        "進捗、統計、日記、支出の表示など、Achievee の機能を提供する目的にのみ使用します。広告には使用せず、販売せず、AI モデルの学習にも使用しません。",
        "Achievee による Google API から取得した情報の利用および転送は、限定的な使用（Limited Use）の要件を含む Google API サービスのユーザーデータに関するポリシーを遵守します (" + GOOGLE_POLICY + ")。",
      ] },
      { h: "データの保護", p: [
        "通信中のデータは HTTPS（TLS）で保護します。日記本文、支出・収入のメモ、週間レビューの内容、連携したツールのアクセストークンは、保存する前に AES-256-GCM で暗号化します。暗号化キーはデータベースとは別にサーバーのシークレットとして保管します。",
        "Google のアクセストークンはログインセッション（暗号化された HTTP-only Cookie）の中にのみ存在し、当サーバーが Google を呼び出すときだけ使用します。ブラウザのスクリプトには公開されず、データベースにも保存しません。",
        "すべてのデータベース要求はご自身のアカウント ID に限定され、本番システムへのアクセスは開発者本人に限られ、Achievee は読み取り専用の Google 権限のみを要求します。",
      ] },
      { h: "第三者提供", p: [
        "ユーザーの情報を第三者に提供しません。ただし、当社に代わって情報を処理するインフラ事業者として Vercel（ホスティング）と Neon（データベース）を利用します。「クイック記録」を使うと、入力した文章は記録に変換するためだけに Anthropic（Claude）へ送信され、Anthropic はそれをモデルの学習に使用しません。同様に、日記で「マロが読んでみようか？」を押すと、その日の日記の文章が気持ちの言葉を提案するためだけに Anthropic へ送信され、学習には使われません。マロの月末の手紙を開くと、その月の記録の数（終えたやること、日記を書いた日など）と選んだ気持ちの言葉が手紙を書くために Anthropic へ送信されます。日記の文章は送信しません。手紙はユーザーのデータとともに保管されます。サポートをご依頼いただいた場合、法令上必要な場合、セキュリティ保護に必要な場合を除き、人がユーザーの情報を閲覧することはありません。",
      ] },
      { h: "保管と削除", p: [
        "アプリ内の「データを削除」から、当社が保存したすべての情報をいつでも削除できます。https://myaccount.google.com/permissions で Achievee のアクセス権を取り消すこともでき、権限がなければ Google の情報は読み取られません。",
      ] },
      { h: "お問い合わせ", p: ["お問い合わせ・ご請求: {contact}"] },
    ],
  },
  es: {
    title: "Política de privacidad", updated: "Última actualización",
    sections: [
      { h: "Qué es Achievee", p: ["Achievee muestra los eventos de tu Google Calendar y tus Google Tasks como progreso diario, y te permite llevar un diario y registrar tus gastos."] },
      { h: "Datos que obtenemos de Google", p: [
        "Con tu consentimiento, Achievee lee (solo lectura) los eventos y la lista de tus calendarios de Google Calendar y tus Google Tasks. También recibimos el ID de tu cuenta de Google, tu correo electrónico y tu nombre para iniciar sesión.",
        "Nunca creamos, editamos ni eliminamos nada en tu cuenta de Google.",
        "Los datos de Google Calendar y Google Tasks se obtienen en el momento para mostrar tus pantallas. No se guardan en nuestra base de datos.",
      ] },
      { h: "Datos que almacenamos", p: [
        "Solo lo que escribes en Achievee: entradas de diario (con estado de ánimo), tus propios eventos de calendario (título, hora), tareas, objetivos diarios y semanales, gastos (categoría, importe, nota), ingresos, ahorros o inversiones (importe, nota) ejercicio (tipo, minutos, nota), totales diarios de agua y proteína y medidas corporales (peso, grasa, músculo), vinculados al ID de tu cuenta de Google. El texto del diario, las revisiones semanales, los títulos de eventos, las tareas, los objetivos y todas las notas y las medidas corporales se cifran en reposo. Si activas el aviso de las 21:00, también guardamos la dirección de notificación de ese dispositivo, tu zona horaria y tu idioma para poder enviarlo; al desactivarlo o borrar tus datos se eliminan.",
        "Tu idioma se guarda en una cookie en tu dispositivo. El inicio de sesión usa una cookie de sesión.",
        "Opcional: si conectas GitHub, Jira o Notion, guardamos cifrado el token de acceso que proporcionas, solo para leer los títulos, enlaces y recuentos de tu actividad (pull requests, revisiones, incidencias, número de commits y títulos de páginas de Notion) al abrir una pantalla. Nunca leemos ni conservamos el contenido de tus páginas de Notion, y esos datos de trabajo no se guardan. Al desconectar, el token se elimina.",
      ] },
      { h: "Cómo usamos los datos", p: [
        "Únicamente para ofrecerte las funciones de Achievee: mostrar tu progreso, estadísticas, diario y gastos. No usamos tus datos para publicidad, no los vendemos y no los usamos para entrenar modelos de IA.",
        "El uso y la transferencia que hace Achievee de la información recibida de las API de Google cumple la Política de datos de usuario de los servicios de API de Google, incluidos los requisitos de uso limitado (" + GOOGLE_POLICY + ").",
      ] },
      { h: "Cómo protegemos tus datos", p: [
        "Los datos en tránsito se protegen con HTTPS (TLS). El texto del diario, las notas de gastos e ingresos, el texto de la revisión semanal y los tokens de acceso de las herramientas conectadas se cifran con AES-256-GCM antes de guardarse. La clave de cifrado es un secreto del servidor, guardado fuera de la base de datos.",
        "Tu token de acceso de Google solo existe dentro de tu sesión iniciada (una cookie cifrada y HTTP-only) y se usa en nuestro servidor para llamar a Google. Nunca se expone a los scripts de tu navegador ni se guarda en nuestra base de datos.",
        "Cada consulta a la base de datos se limita a tu propio ID de cuenta, el acceso a los sistemas de producción está restringido al desarrollador, y Achievee solo solicita permisos de Google de solo lectura.",
      ] },
      { h: "Compartir datos", p: [
        "No compartimos tus datos con terceros, salvo los proveedores de infraestructura que los procesan por nosotros: Vercel (alojamiento) y Neon (base de datos). Si usas «Registro rápido», la frase que escribes se envía a Anthropic (Claude) solo para convertirla en registros; Anthropic no la usa para entrenar sus modelos. Del mismo modo, si tocas «¿Lo lee Mallow?» en tu diario, el texto de ese día se envía a Anthropic solo para sugerir palabras de emociones, y no se usa para entrenar. Al abrir la carta mensual de Mallow, los recuentos de ese mes (como tareas terminadas y días de diario) y las palabras de emociones que elegiste se envían a Anthropic para escribirla, sin el texto de tu diario; la carta se guarda con tus datos. Ninguna persona lee tus datos, salvo que solicites soporte, lo exija la ley o sea necesario para proteger la seguridad.",
      ] },
      { h: "Conservación y eliminación", p: [
        "Puedes eliminar todo lo que guardamos sobre ti en cualquier momento con “Eliminar mis datos” dentro de la app. También puedes revocar el acceso de Achievee en https://myaccount.google.com/permissions; sin acceso, no se lee ningún dato de Google.",
      ] },
      { h: "Contacto", p: ["Preguntas o solicitudes: {contact}"] },
    ],
  },
};
