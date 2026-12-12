import { COURSE_PATH, lessonPath } from '../lessonManifest';

/**
 * The final test of the beginner path: ten questions, one concept each, and
 * the lessons that teach them in the order a beginner should take them.
 *
 * Every question names the lesson that teaches its answer, so a learner who
 * misses one is sent back to the place that explains it rather than told a
 * letter. Each question also offers "I have not learned this", which is how a
 * learner — or anyone checking whether the lessons teach — answers honestly
 * instead of guessing.
 */

export type ExamLocale = 'en' | 'ja';

export interface Localised {
  readonly en: string;
  readonly ja: string;
}

/** One stop on the path the test covers, in the order to take it. */
export interface PathStop {
  readonly id: string;
  readonly path: string;
  /**
   * What the address adds to open the lesson on the view the stop is about,
   * as `name=value` (the Dynamic Routing lesson opens on RIP; `protocol=bgp`).
   */
  readonly query?: string;
  readonly title: Localised;
  /**
   * The topic, in one line — never the answer. Learners in trials passed
   * questions from these lines alone, which measured the index, not the lessons.
   */
  readonly teaches: Localised;
}

export interface ExamQuestion {
  readonly id: string;
  readonly prompt: Localised;
  /** Four answers; the fifth, "not learned", is added by the page. */
  readonly options: readonly [Localised, Localised, Localised, Localised];
  /** Index into `options` of the right answer. */
  readonly answer: 0 | 1 | 2 | 3;
  /** Why the right answer is right, shown after marking. */
  readonly explanation: Localised;
  /** The `PathStop` id whose lesson teaches this. */
  readonly taughtBy: string;
  /**
   * What its review link adds, as `name=value`, when its stop's lesson has a
   * scene for exactly this question (the ARP lesson's `scene=local`); else the
   * stop's own.
   */
  readonly reviewQuery?: string;
}

export const EXAM_PATH: readonly PathStop[] = [
  {
    id: 'course',
    path: COURSE_PATH,
    title: { en: 'Getting started (6 steps)', ja: '入門コース（6 ステップ）' },
    teaches: {
      en: 'The pieces of a network and how they connect',
      ja: 'ネットワークの部品と、そのつながり方',
    },
  },
  {
    id: 'subnetting',
    path: lessonPath('/learning/subnetting'),
    title: { en: 'Subnetting drill', ja: 'サブネットの練習' },
    teaches: {
      en: 'Reading an address and its /number',
      ja: 'アドレスと「/数字」の読み方',
    },
  },
  {
    id: 'arp',
    path: lessonPath('/networking/arp'),
    title: { en: 'ARP basics', ja: 'ARP の基本' },
    teaches: {
      en: 'What happens before the first packet leaves',
      ja: '最初のパケットが出ていく前に起きること',
    },
  },
  {
    id: 'routing',
    path: lessonPath('/routing/client-server'),
    title: { en: 'Client and server', ja: 'クライアントとサーバ' },
    teaches: {
      en: 'Crossing from one network to another',
      ja: 'ネットワークからネットワークへ渡るとき',
    },
  },
  {
    id: 'tcp',
    path: lessonPath('/simulation/tcp-handshake'),
    title: { en: 'TCP handshake', ja: 'TCP のハンドシェイク' },
    teaches: {
      en: 'How TCP starts a conversation',
      ja: 'TCP の会話の始め方',
    },
  },
  {
    id: 'tcp-flow',
    path: lessonPath('/simulation/tcp-flow-control'),
    title: { en: 'TCP flow control', ja: 'TCP のフロー制御' },
    teaches: {
      en: 'How a receiver keeps a sender from overrunning it',
      ja: '受信側が送信側の送りすぎを防ぐしくみ',
    },
  },
  {
    id: 'websocket',
    path: lessonPath('/networking/websocket'),
    title: {
      en: 'Polling, long polling and WebSocket',
      ja: 'ポーリング、ロングポーリング、WebSocket',
    },
    teaches: {
      en: 'Requests over a connection that may drop',
      ja: '切れるかもしれない接続で送る要求',
    },
  },
  {
    id: 'udp',
    path: lessonPath('/networking/udp'),
    title: { en: 'UDP datagram', ja: 'UDP のデータグラム' },
    teaches: {
      en: 'How UDP differs from TCP',
      ja: 'UDP と TCP の違い',
    },
  },
  {
    id: 'dns',
    path: lessonPath('/services/dhcp-dns'),
    title: { en: 'DHCP and DNS', ja: 'DHCP と DNS' },
    teaches: {
      en: 'Two services every device relies on',
      ja: 'どの機器も頼っている 2 つのサービス',
    },
  },
  {
    id: 'dhcp-lease',
    path: lessonPath('/networking/dhcp-lease'),
    title: { en: 'DHCP lease lifecycle', ja: 'DHCP リースのライフサイクル' },
    teaches: {
      en: 'What a client does as its lease runs on',
      ja: 'リースの期間中にクライアントがすること',
    },
  },
  {
    id: 'dns-resolution',
    path: lessonPath('/services/dns-resolution'),
    title: { en: 'DNS resolution and caching', ja: 'DNS の名前解決とキャッシュ' },
    teaches: {
      en: 'How a name is found, and why the second time is quicker',
      ja: '名前の見つけ方と、2 回目が速い理由',
    },
  },
  {
    id: 'nat',
    path: lessonPath('/simulation/nat'),
    title: { en: 'NAT / PAT', ja: 'NAT / PAT' },
    teaches: {
      en: 'What the edge router does to addresses',
      ja: '出口のルータがアドレスにすること',
    },
  },
  {
    id: 'cgnat',
    path: lessonPath('/networking/cgnat'),
    title: { en: 'Carrier-grade NAT', ja: 'キャリアグレード NAT' },
    teaches: {
      en: 'Many subscribers on one public address',
      ja: '1 つのグローバルアドレスを使う多くの加入者',
    },
  },
];

/**
 * Each question puts its idea into a small situation, so it is answered by
 * using the idea rather than by recognising a sentence from a lesson. The four
 * options are of similar length, the right one is never the longest, and every
 * wrong one is a mistake beginners were seen to make (DNS taken for DHCP, a
 * switch taken for a router, "UDP has a handshake too"). The page shows the
 * options in a new order on every attempt.
 */
export const EXAM_QUESTIONS: readonly ExamQuestion[] = [
  {
    id: 'packet-destination',
    prompt: {
      en: 'PC-A (10.0.0.11), PC-B (10.0.0.12) and PC-C (10.0.0.13) share one switch. PC-A sends a packet with 10.0.0.13 written on it as the destination. Which machine is it for?',
      ja: 'PC-A（10.0.0.11）、PC-B（10.0.0.12）、PC-C（10.0.0.13）が 1 台のスイッチにつながっています。PC-A が、宛先に 10.0.0.13 と書いたパケットを送りました。これはどの機器あてですか？',
    },
    options: [
      {
        en: 'All three, since each starts with 10.0.0',
        ja: 'どれも 10.0.0 で始まるので 3 台とも',
      },
      { en: 'Only PC-C, the one with that address', ja: 'そのアドレスを持つ PC-C だけ' },
      {
        en: 'Nobody, since no name is written on it',
        ja: '名前が書いていないので、だれでもない',
      },
      {
        en: 'The switch, since it sits in the middle',
        ja: '途中にあるスイッチが受け取って終わり',
      },
    ],
    answer: 1,
    explanation: {
      en: 'It is for PC-C only. An IP address is one machine’s address, and a packet goes to the address written on it, the way a letter does. 10.0.0 is the part the three share (their network); the last number, 13, picks out PC-C. See step 1 of Getting started.',
      ja: 'PC-C だけに届きます。IP アドレスは機器ごとの住所で、パケットは手紙のように、書かれた住所あてに届きます。10.0.0 は 3 台に共通の部分（ネットワーク）で、最後の 13 が PC-C を指します。入門コースのステップ 1 で見られます。',
    },
    taughtBy: 'course',
  },
  {
    id: 'same-network',
    prompt: {
      en: 'A PC has the address 192.168.1.10/24. Which of these addresses is on the same network as the PC?',
      ja: 'ある PC のアドレスは 192.168.1.10/24 です。この PC と同じネットワークにいるのは、次のどのアドレスですか？',
    },
    options: [
      { en: '192.168.2.10', ja: '192.168.2.10' },
      { en: '192.168.10.10', ja: '192.168.10.10' },
      { en: '192.168.1.200', ja: '192.168.1.200' },
      { en: '192.169.1.200', ja: '192.169.1.200' },
    ],
    answer: 2,
    explanation: {
      en: 'Only 192.168.1.200 is on the same network. /24 means the first three numbers name the network and the last number names the machine. The PC’s network is 192.168.1, and every other choice differs somewhere in its first three numbers. See the Subnetting drill.',
      ja: '同じネットワークにいるのは 192.168.1.200 だけです。/24 は「最初の 3 つの数がネットワーク、最後の数が機器」という意味です。この PC のネットワークは 192.168.1 で、ほかの選択肢は最初の 3 つの数のどこかが違います。レッスン「サブネットの練習」で確かめられます。',
    },
    taughtBy: 'subnetting',
  },
  {
    id: 'tcp-zero-window',
    prompt: {
      en: 'A server’s application has stopped reading, and the server’s ACKs now show a window of 0. The sender still has data to send. What does the sender do?',
      ja: 'サーバのアプリが読むのをやめ、サーバの ACK のウィンドウが 0 になりました。送信側にはまだ送るデータがあります。送信側はどうしますか？',
    },
    options: [
      { en: 'Goes on sending, and the server stores it', ja: '送り続け、サーバがためておく' },
      { en: 'Stops new data and probes now and then', ja: '新しいデータを止め、ときどき確かめる' },
      { en: 'Closes the connection with a FIN at once', ja: 'すぐに FIN を送って接続を閉じる' },
      {
        en: 'Halves cwnd, as it does after a loss',
        ja: '損失のときと同じように cwnd を半分にする',
      },
    ],
    answer: 1,
    explanation: {
      en: 'It stops new data, because a window of 0 means the receiver has no room. Nothing is lost and the connection stays open. Now and then it sends a one-byte probe, which the receiver answers with its current window, because a window update can be lost. When the application reads again, a window update lets the sender go on. The TCP flow control lesson shows it.',
      ja: '新しいデータを止めます。ウィンドウ 0 は、受信側に空きがないという意味です。何も失われていないので、接続は開いたままです。ウィンドウ更新が失われることもあるので、送信側はときどき 1 バイトのプローブを送り、受信側がいまのウィンドウを返します。アプリがまた読むと、ウィンドウ更新が届いて送信側は続きを送ります。「TCP のフロー制御」のレッスンで見られます。',
    },
    taughtBy: 'tcp-flow',
  },
  {
    id: 'tcp-mss',
    prompt: {
      en: 'In the handshake a client announces MSS 1460 and the server announces MSS 1000. What is the most data the client can put in one segment?',
      ja: 'ハンドシェイクで、クライアントは MSS 1460、サーバは MSS 1000 と知らせました。クライアントが 1 つのセグメントに入れられるデータは最大いくつですか？',
    },
    options: [
      { en: '1000 bytes', ja: '1000 バイト' },
      { en: '1230 bytes', ja: '1230 バイト' },
      { en: '1460 bytes', ja: '1460 バイト' },
      { en: '2460 bytes', ja: '2460 バイト' },
    ],
    answer: 0,
    explanation: {
      en: '1000 bytes. MSS is what an end says it will receive, so the client may not send the server more than 1000, and it keeps to its own limit as well. The smaller figure decides. The two ends do not meet in the middle, and the figures are not added. The TCP flow control lesson lets you change the server’s MSS.',
      ja: '1000 バイトです。MSS は「自分はここまで受け取れる」という知らせなので、クライアントはサーバへ 1000 バイトより多くは送れません。自分の上限も超えません。小さいほうで決まります。間を取ることも、足すこともありません。「TCP のフロー制御」のレッスンで、サーバの MSS を変えて確かめられます。',
    },
    taughtBy: 'tcp-flow',
  },
  {
    id: 'first-packet',
    prompt: {
      en: 'PC-A is about to send its first packet to 10.0.0.12, a machine on its own network. It already knows that IP address. What does it still need, and how does it get it?',
      ja: 'PC-A が、同じネットワークにいる 10.0.0.12 へ最初のパケットを送ろうとしています。相手の IP アドレスは分かっています。まだ足りないものは何で、どうやって手に入れますか？',
    },
    options: [
      {
        en: 'The MAC address of 10.0.0.12; it asks with ARP',
        ja: '相手の MAC アドレス。ARP で尋ねる',
      },
      {
        en: 'The name of the 10.0.0.12 machine; it asks with DNS',
        ja: '相手の機器に付いた名前。DNS で尋ねる',
      },
      {
        en: 'An IP address of its own; it asks with DHCP',
        ja: '自分が使う IP アドレス。DHCP で借りる',
      },
      {
        en: 'A global address to share; it asks with NAT',
        ja: '外で使うグローバルアドレス。NAT でもらう',
      },
    ],
    answer: 0,
    explanation: {
      en: 'It needs the other machine’s MAC address. An IP address says where the packet is finally going; a MAC address says which machine takes it on this stretch of cable. ARP asks everyone on the network who has that IP address, and the owner answers with its MAC address. See ARP basics.',
      ja: '足りないのは相手の MAC アドレスです。IP アドレスは最終的な行き先、MAC アドレスは「このケーブルの区間で受け取る機器」の番号です。ARP は同じネットワークの全員に「この IP アドレスの持ち主は？」と尋ね、持ち主が MAC アドレスを答えます。レッスン「ARP の基本」で見られます。',
    },
    taughtBy: 'arp',
    // The ARP lesson's scene on one network teaches it (REQ-346).
    reviewQuery: 'scene=local',
  },
  {
    id: 'dns-second-lookup',
    prompt: {
      en: 'Your laptop opened www.example.com through the office DNS server a minute ago; the answer it got had a TTL of 300 seconds. Now a colleague asks the same server for the same name. What does the server do?',
      ja: '1 分前、あなたのノート PC は会社の DNS サーバーを通して www.example.com を開きました。受け取った答えの TTL は 300 秒でした。いま同僚が、同じサーバーに同じ名前を尋ねます。サーバーはどうしますか。',
    },
    options: [
      {
        en: 'Asks the root, then the com server, then example.com’s server again',
        ja: 'もう一度ルート、com、example.com のサーバーの順に聞く',
      },
      {
        en: 'Answers at once from what it kept, with the TTL now about 240',
        ja: '覚えている答えをすぐ返す。TTL は残りの約 240 になる',
      },
      {
        en: 'Tells your colleague to ask your laptop for the address',
        ja: 'アドレスはあなたの PC に聞くよう同僚に伝える',
      },
      {
        en: 'Answers from what it kept, with the TTL of 300 again',
        ja: '覚えている答えを返す。TTL は前と同じ 300 のまま',
      },
    ],
    answer: 1,
    explanation: {
      en: 'The first time, the DNS server had to find the name: it asked a root server, which pointed it to the com servers, which pointed it to example.com’s own server, which gave the address. It keeps that answer for its TTL, so the next person is answered at once. What it hands on is what is left of the time: 300 seconds minus the 60 it has kept it, so about 240. After 300 seconds it asks again. See DNS resolution and caching.',
      ja: '1 回目は、DNS サーバーが名前を探す必要がありました。ルートサーバーに聞くと com のサーバーを教えられ、com のサーバーに聞くと example.com のサーバーを教えられ、そこがアドレスを答えました。サーバーはこの答えを TTL のあいだ覚えておくので、次の人にはすぐ答えます。渡す TTL は残りの時間で、300 秒から覚えていた 60 秒を引いた、約 240 です。300 秒が過ぎたら、また聞きに行きます。「DNS の名前解決とキャッシュ」を見てください。',
    },
    taughtBy: 'dns-resolution',
  },
  {
    id: 'tcp-next',
    prompt: {
      en: 'A browser is opening a TCP connection to a web server. The browser has sent SYN, and the server has answered SYN-ACK. What comes next?',
      ja: 'ブラウザが Web サーバに TCP で接続しようとしています。ブラウザが SYN を送り、サーバが SYN-ACK を返しました。次に起きるのはどれですか？',
    },
    options: [
      { en: 'The server sends the page at once', ja: 'サーバがすぐにページを送る' },
      { en: 'The browser sends its SYN again', ja: 'ブラウザが SYN をもう一度送る' },
      { en: 'The browser sends an ACK back', ja: 'ブラウザが ACK を返す' },
      { en: 'The server sends a FIN to finish', ja: 'サーバが FIN を送って終える' },
    ],
    answer: 2,
    explanation: {
      en: 'The browser sends an ACK. Before any data, TCP makes a connection with three messages: SYN, SYN-ACK, ACK. It is like a phone call: "hello?", "yes, I hear you", "right, let us talk". Data can be sent only after the third. See TCP handshake.',
      ja: 'ブラウザが ACK を返します。TCP はデータを送る前に、SYN、SYN-ACK、ACK の 3 回のやり取りで接続を作ります。電話の「もしもし」「はい、聞こえます」「では話します」と同じです。3 回目が済んでから、データを送れます。レッスン「TCP のハンドシェイク」で見られます。',
    },
    taughtBy: 'tcp',
  },
  {
    id: 'udp-lost',
    prompt: {
      en: 'An app sends one message to a server with UDP. The message is lost on the way. What does UDP do about it?',
      ja: 'アプリが UDP でサーバにメッセージを 1 つ送りました。途中でそれが失われました。UDP はどうしますか？',
    },
    options: [
      {
        en: 'It notices the loss and sends it once more',
        ja: '失われたと気づいて、同じものを送り直す',
      },
      {
        en: 'It redoes its handshake, then sends again',
        ja: 'ハンドシェイクからやり直して、送り直す',
      },
      {
        en: 'It waits until the server asks for it again',
        ja: 'サーバから「もう一度」と頼まれるのを待つ',
      },
      { en: 'Nothing: it never checks that it arrived', ja: '何もしない。届いたかを確かめない' },
    ],
    answer: 3,
    explanation: {
      en: 'UDP does nothing. It sends at once with no handshake and never checks that the message arrived, so it cannot know that one was lost. That is what it gives up for speed; TCP is the one that notices and sends again. See UDP datagram.',
      ja: 'UDP は何もしません。ハンドシェイクなしですぐ送り、届いたかどうかを確かめないので、失われたことに気づけません。速さと引き換えに手放したものです。気づいて送り直すのは TCP です。レッスン「UDP のデータグラム」で見られます。',
    },
    taughtBy: 'udp',
  },
  {
    id: 'name-fails',
    prompt: {
      en: 'A laptop gets all its settings from DHCP. It opens a page when you type the server’s IP address, but not when you type www.example.com. Which setting it was given is most likely wrong?',
      ja: 'ノート PC は設定をすべて DHCP で受け取っています。サーバの IP アドレスを打つとページが開きますが、www.example.com と打つと開きません。受け取った設定のうち、まちがっている可能性が高いのはどれですか？',
    },
    options: [
      { en: 'The default gateway', ja: 'デフォルトゲートウェイ' },
      { en: 'The DNS server', ja: 'DNS サーバ' },
      { en: 'The subnet mask', ja: 'サブネットマスク' },
      { en: 'The lease time', ja: 'リースの期間' },
    ],
    answer: 1,
    explanation: {
      en: 'Typing the address works, so the gateway and mask are fine; only turning the name into an address fails, and that is the DNS server the laptop was given. The DHCP and DNS lesson shows DHCP handing out the DNS server.',
      ja: 'アドレスを打てば開くので、ゲートウェイとマスクは正しく、失敗しているのは名前をアドレスに変える部分だけです。それを受け持つのが、受け取った DNS サーバのアドレスです。DHCP と DNS のレッスンで、DHCP が DNS サーバを渡す様子が見られます。',
    },
    taughtBy: 'dns',
  },
  {
    id: 'nat-sender',
    prompt: {
      en: 'At home, a phone (192.168.1.10) and a laptop (192.168.1.11) open the same website through one router. The router’s global address is 203.0.113.1. Which sender address does the website see?',
      ja: '家で、スマホ（192.168.1.10）とノート PC（192.168.1.11）が、1 台のルータを通って同じ Web サイトを開きます。ルータのグローバルアドレスは 203.0.113.1 です。Web サイトから見える送り主のアドレスはどれですか？',
    },
    options: [
      {
        en: '192.168.1.10 and 192.168.1.11, unchanged',
        ja: '192.168.1.10 と 192.168.1.11 のまま',
      },
      {
        en: 'A different global address for each one',
        ja: '機器ごとに別々のグローバルアドレス',
      },
      { en: '203.0.113.1 for both of the devices', ja: '2 台とも同じ 203.0.113.1' },
      {
        en: '192.168.1.1, the router’s inside address',
        ja: 'ルータの内側のアドレス 192.168.1.1',
      },
    ],
    answer: 2,
    explanation: {
      en: 'The website sees 203.0.113.1 for both. Private addresses such as 192.168.1.10 are reused in every home and office, so the internet has no single place to deliver them to. That is why the router rewrites the sender to its own global address on the way out, and puts the private one back on the reply. It tells the two devices apart by port number, the number of a window inside a machine. See NAT / PAT.',
      ja: 'Web サイトから見えるのは、2 台とも 203.0.113.1 です。192.168.1.10 のようなプライベートアドレスは、どの家や会社でも同じものを使い回しています。だからインターネットには、その住所の届け先が 1 つに決まりません。そこでルータは、外へ出るときに送り主を自分のグローバルアドレスに書き換え、返事が来たら元に戻します。2 台の区別はポート番号（機器の中の窓口の番号）でつけます。レッスン「NAT / PAT」で見られます。',
    },
    taughtBy: 'nat',
  },
];

/** A test is passed at eight of ten. */
export const EXAM_PASS_MARK = 8;

/** The answer recorded for a question: an option index, or "not learned". */
export type ExamAnswer = 0 | 1 | 2 | 3 | 'not-learned';

export interface ExamResult {
  readonly score: number;
  readonly passed: boolean;
  readonly perQuestion: readonly { readonly id: string; readonly correct: boolean }[];
}

/**
 * One level of the final test: its own path, in order, and its own ten
 * questions. Level 1 is the beginner path; later levels build on it and end
 * at questions an experienced engineer has to think hard about — every one of
 * them still answerable from a lesson in this product.
 */
export interface ExamLevel {
  readonly level: number;
  readonly title: Localised;
  /** One line on who the level is for, shown before the path. */
  readonly summary: Localised;
  readonly path: readonly PathStop[];
  /** The original ten: what an attempt asks where the level has no pool. */
  readonly questions: readonly ExamQuestion[];
  /** Ten topic slots, each a few questions taught by one stop (REQ-194). */
  readonly slots?: readonly (readonly ExamQuestion[])[];
}

export const EXAM_LEVEL_1: ExamLevel = {
  level: 1,
  title: { en: 'Stage 4 · Transport and services', ja: 'ステージ 4・トランスポートとサービス' },
  summary: {
    en: 'The parts of a network, addresses, and the services every device relies on.',
    ja: 'ネットワークの部品、アドレス、どの機器も頼っているサービス。',
  },
  path: EXAM_PATH,
  questions: EXAM_QUESTIONS,
};

/** Mark a set of answers for one level; unanswered or "not learned" scores nothing. */
export function scoreLevel(
  level: ExamLevel,
  answers: Readonly<Record<string, ExamAnswer | undefined>>,
): ExamResult {
  return scoreQuestions(level.questions, answers);
}

/** Mark the answers to the questions an attempt asked. */
export function scoreQuestions(
  questions: readonly ExamQuestion[],
  answers: Readonly<Record<string, ExamAnswer | undefined>>,
): ExamResult {
  const perQuestion = questions.map((question) => ({
    id: question.id,
    correct: answers[question.id] === question.answer,
  }));
  const score = perQuestion.filter((entry) => entry.correct).length;
  return { score, passed: score >= EXAM_PASS_MARK, perQuestion };
}

/** Mark the level-1 test. */
export function scoreExam(answers: Readonly<Record<string, ExamAnswer | undefined>>): ExamResult {
  return scoreLevel(EXAM_LEVEL_1, answers);
}

export function levelStop(level: ExamLevel, id: string): PathStop | undefined {
  return level.path.find((stop) => stop.id === id);
}

export function examStop(id: string): PathStop | undefined {
  return levelStop(EXAM_LEVEL_1, id);
}
