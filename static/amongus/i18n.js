// =========================================================================
// AMONG US · THE SKELD — FULL BILINGUAL (ENGLISH / 简体中文) I18N MODULE
// Translates EVERY room, hallway, minimap label, full map label, HUD, lobby,
// setting, meeting tablet, quick-chat, and all 15 Skeld task mini-games!
// =========================================================================

let _lang = localStorage.getItem("au_lang") === "zh" ? "zh" : "en";

export function getLang() {
  return _lang;
}

export function setLang(lang) {
  _lang = lang === "zh" ? "zh" : "en";
  localStorage.setItem("au_lang", _lang);
  return _lang;
}

export const ROOM_ZH = {
  "Cafeteria": "餐厅",
  "Weapons": "武器室",
  "O2": "氧气室",
  "Navigation": "导航室",
  "Shields": "护盾室",
  "Communications": "通讯室",
  "Comms": "通讯室",
  "Storage": "储藏室",
  "Admin": "管理室",
  "Electrical": "电力室",
  "Lower Engine": "下引擎室",
  "Reactor": "反应堆",
  "Security": "监控室",
  "Upper Engine": "上引擎室",
  "MedBay": "医疗室",
  // Hallways & Entry Vestibules
  "Upper Hall": "北走廊",
  "West Hall": "西走廊",
  "Lower Hall": "南走廊",
  "Central Hall": "中央走廊",
  "Weapons Hall": "武器走廊",
  "East Hall": "东走廊",
  "Shields Hall": "护盾走廊",
  "MedBay Entry": "医疗室通道",
  "Reactor Entry": "反应堆通道",
  "Security Entry": "监控室通道",
  "Elec Entry": "电力室通道",
  "Admin Entry": "管理室通道",
  "O2 Entry": "氧气室通道",
  "Nav Hall": "导航走廊",
  "Comms Entry": "通讯室通道",
  "THE SKELD": "骷髅飞船",
  "CORRIDOR": "走廊",
};

export const COLOR_ZH = {
  red: "红", blue: "蓝", green: "绿", pink: "粉",
  orange: "橙", yellow: "黄", black: "黑", white: "白",
  purple: "紫", brown: "棕", cyan: "青", lime: "浅绿",
};

export const CAM_ZH = {
  "Upper Hall / MedBay": "北走廊 / 医疗室",
  "Security / Reactor": "监控室 / 反应堆",
  "Admin / Cafeteria": "管理室 / 餐厅",
  "Navigation / O2": "导航室 / 氧气室",
};

export const TASK_TITLE_ZH = {
  "Swipe Card": "刷卡",
  "Fix Wiring": "接电线",
  "Clear Asteroids": "打陨石",
  "Submit Scan": "提交体检扫描",
  "Prime Shields": "开启护盾",
  "Clean O2 Filter": "清理氧气滤网",
  "Unlock Manifolds": "解锁反应堆面板",
  "Stabilize Steering": "稳定航向",
  "Chart Course": "规划航线",
  "Calibrate Distributor": "校准配电器",
  "Upload Data": "传输数据",
  "Download Data": "下载数据",
  "Fuel Engines": "给引擎加油",
  "Start Reactor": "启动反应堆",
  "Empty Garbage": "倒垃圾",
  "Divert Power": "分流电力",
  "Inspect Sample": "检测样本",
};

export const TASK_GAME_STEP_ZH = {
  swipe_card: "刷卡",
  wiring: "接电线",
  asteroids: "打陨石",
  medscan: "提交体检扫描",
  shields: "开启护盾",
  o2_filter: "清理氧气滤网",
  manifolds: "解锁面板",
  steering: "稳定航向",
  chart_course: "规划航线",
  distributor: "校准配电器",
  download: "下载数据",
  upload: "上传数据",
  fuel_can: "装满油桶",
  fuel_engine: "给引擎加油",
  simon_reactor: "启动反应堆",
  garbage: "倒垃圾",
  divert_start: "分流电力",
  divert_end: "接收电力",
  sample: "检测样本",
};

export const SAB_KIND_ZH = {
  reactor: "反应堆熔毁",
  o2: "氧气耗尽",
  lights: "停电破坏",
};

export const SAB_STATION_ZH = {
  "Upper Reactor Scanner": "反应堆上方掌纹仪",
  "Lower Reactor Scanner": "反应堆下方掌纹仪",
  "O2 Oxygen Keypad": "氧气室密码锁",
  "Admin Oxygen Keypad": "管理室氧气密码锁",
  "Electrical Breaker Panel": "电力室电闸箱",
};

export const UI_DICT = {
  en: {
    pageTitle: "AMONG US · The Skeld — Wreavo",
    backHome: "← WREAVO",
    logoPill: "AMONG US",
    subTitle: "THE SKELD · 1:1 EDITION WITH SMART AI BOTS",
    gfxLabel: "GRAPHICS:",
    gfx_potato: "🥔 Potato",
    gfx_low: "📉 Low",
    gfx_medium: "⚖️ Medium",
    gfx_high: "✨ High",
    gfx_extreme: "🔥 Extreme",
    soundOn: "🔊 Sound",
    soundOff: "🔇 Muted",
    crewSetup: "CREWMATE SETUP",
    soloOrOnline: "SOLO + BOTS OR ONLINE",
    yourName: "YOUR NAME",
    suitColor: "SUIT COLOR",
    playNowBots: "▶ PLAY NOW WITH SMART BOTS",
    createLobby: "CREATE MULTIPLAYER LOBBY",
    roomCodePh: "ROOM CODE",
    joinRoom: "JOIN ROOM",
    roomCodeLbl: "ROOM CODE",
    copy: "Copy",
    leave: "Leave",
    playersInLobby: "PLAYERS IN LOBBY (EMPTY SLOTS AUTO-FILL WITH SMART BOTS)",
    launchSkeld: "▶ LAUNCH THE SKELD",
    waitHost: "Waiting for host to launch...",
    botFillText: (n) => `+ ${n} Smart AI Bots on Launch`,
    youSuffix: " (You)",
    rulesTitle: "MATCH RULES & SMART BOT SETTINGS",
    rulesSub: "1:1 SKELD · VENTS · CAMS · SHAPESHIFTER",
    cfgTotalP: "TOTAL PLAYERS (WITH BOTS)",
    cfgImps: "IMPOSTORS",
    opt1Imp: "1 Impostor",
    opt2Imp: "2 Impostors (7+ Players)",
    cfgWhoImp: "IMPOSTOR #1",
    cfgWhoImp2: "IMPOSTOR #2 (2-IMP MODE)",
    optRandom: "Random (Classic)",
    optHostImp: "Force ME as Impostor",
    optHostCrew: "Force ME as Crewmate",
    optForcePlayer: (n) => `Force ${n} as Impostor`,
    optForceBot: (n) => `Force Bot: ${n}`,
    voteCountWord: (n) => `${n} vote${n === 1 ? "" : "s"}`,
    skipWord: "Skip",
    cfgBotIntel: "BOT INTELLIGENCE",
    optCasual: "Casual (Chill Memory)",
    optSmart: "Smart (Balanced Human Memory)",
    optDetective: "Detective (Sharp Alibi Checks)",
    cfgKillCd: "KILL COOLDOWN",
    cfgKillDist: "KILL DISTANCE",
    optShort: "Short",
    optMed: "Medium",
    optLong: "Long",
    cfgSpeed: "PLAYER SPEED",
    cfgTasks: "TASKS PER CREWMATE",
    cfgCrewVis: "CREW VISION (LESS FOG)",
    cfgImpVis: "IMPOSTOR VISION",
    cfgShDur: "SHAPESHIFT DURATION",
    cfgShCd: "SHAPESHIFT COOLDOWN",
    cfgDisc: "DISCUSSION TIME",
    cfgVote: "VOTING TIME",
    chkShapeshifter: "🧬 Shapeshifter",
    chkConfirmEjects: "🛰️ Confirm Ejects",
    chkVisualTasks: "🩺 Visual Tasks",
    botRenameTitle: "🎨 RENAME BOTS BY COLOR (EASIER TO TYPE)",
    botUseColors: "Use Colors",
    botResetNames: "Reset",
    tasksTabLbl: "Tasks",
    settingsTitle: "SETTINGS",
    toggleRadarBtn: "🗺️ Toggle Radar",
    ttsOn: "🗣️ TTS: ON",
    ttsOff: "🗣️ TTS: OFF",
    typingMsg: (n) => `${n} is typing...`,

    // HUD
    totalTasks: "TOTAL TASKS COMPLETED",
    hudMapBtn: "🗺️ Map [Tab]",
    hudLeaveBtn: "Leave",
    aliveBadge: (a, t) => `👥 ${a}/${t} ALIVE`,
    locRoomTag: "ROOM",
    locHallTag: "HALLWAY",
    minimapTitle: "SKELD RADAR",
    controlsHint: "WASD Move · <b>E</b> Use · <b>R</b> Report · <b>Tab</b> Map",
    roleCrew: "🧑‍🚀 CREWMATE",
    roleImp: "🔪 IMPOSTOR",
    roleShifted: (s) => `🧬 SHAPESHIFTED (${s}s)`,
    roleGhostCrew: "👻 GHOST — FINISH TASKS!",
    roleGhostImp: "👻 GHOST IMPOSTOR",
    fakeTasksHdr: "🔪 Fake Tasks (Blend In & Sabotage!):",
    actSab: "Sabotage",
    actShift: "Shift",
    actUnshift: "Unshift",
    actVent: "Vent",
    actExitVent: "Exit Vent",
    actKill: "Kill",
    actReport: "Report",
    actUse: "Use",
    useEmergency: "Emergency",
    useCams: "Security Cams",
    useAdmin: "Admin Map",
    useFixSab: (k) => `Fix ${k}`,
    sabReactorBanner: (s, h) => `☢️ REACTOR MELTDOWN IN ${s}s (${h}/2 SCANNERS)`,
    sabO2Banner: (s, f) => `💨 O2 DEPLETED IN ${s}s (${f}/2 FIXED)`,
    sabLightsBanner: "💡 LIGHTS SABOTAGED — FIX BREAKERS IN ELECTRICAL!",
    closeBtn: "✕ Close",
    closeMapBtn: "✕ Close [Tab]",
    exitCamsBtn: "✕ Exit Cams",
    cancelBtn: "✕ Cancel",
    camsTitle: "📹 SECURITY CAMERAS — LIVE FEED (HALLWAY LIGHTS BLINKING RED)",
    shiftTitle: "🧬 SHAPESHIFT — CHOOSE DISGUISE TARGET",
    mapTitleNormal: "🗺️ THE SKELD — SHIP MAP & TASK LOCATIONS",
    mapTitleSab: "⚡ IMPOSTOR SABOTAGE & BLAST DOORS",
    mapTitleAdmin: "🛰️ ADMIN TABLE — LIVE CREW LOCATIONS",
    sabBtnReactor: "☢️ Reactor Meltdown",
    sabBtnO2: "💨 O2 Depleted",
    sabBtnLights: "💡 Fix Lights",
    sabBtnDoor: (r) => `🚪 Close ${r}`,

    // Meeting / Splash
    meetingBodyTitle: (r, v) => `💀 DEAD BODY REPORTED IN ${r} · ${v}`,
    meetingEmergTitle: (n) => `🚨 EMERGENCY MEETING CALLED BY ${n}`,
    discTimer: (s) => `DISCUSSION: ${s}s`,
    voteTimer: (s) => `VOTING ENDS: ${s}s`,
    partnerBanner: "🔪 IMPOSTOR PARTNER:",
    soloImpBanner: "🔪 YOU ARE THE SOLO IMPOSTOR — DECEIVE THE CREW",
    tagPartner: "🔪 PARTNER",
    tagImp: "🔪 IMP",
    tagVoted: "VOTED",
    tagDead: "DEAD",
    ghostTag: " (Ghost)",
    skipVote: "⏭️ SKIP VOTE",
    confirmVote: "✅ CONFIRM VOTE",
    qc: [
      { label: "where", text: "where" },
      { label: "who sus", text: "who sus" },
      { label: "might be ss", text: "might be ss" },
      { label: "skip?", text: "skip?" },
    ],
    chatPh: "talk to bots... e.g. 'red where were u', 'blue sus', 'skip'",
    sendBtn: "Send",
    introCrew: "CREWMATE",
    introImp: "IMPOSTOR",
    introSS: " · SHAPESHIFTER",
    introSubImp: "Sabotage The Skeld, use Vents, Shapeshift to frame Crewmates, and eliminate everyone before tasks finish!",
    introSubCrew: (n) => `There ${n > 1 ? `are ${n} Impostors` : "is 1 Impostor"} among us. Complete tasks, watch Security Cams & catch liars in chat!`,
    ejectedTitle: (n) => (n ? `${n} EJECTED` : "NO ONE EJECTED"),
    noOneEjected: "No one was ejected.",
    crewWin: "CREWMATES WIN!",
    impWin: "IMPOSTORS WIN!",
    backToLobby: "▶ BACK TO LOBBY",
    homeBtn: "← HOME",
    toastCopied: "Room Code copied!",
    toastEnterCode: "Enter a 4-letter Room Code!",
    toastReconn: "reconnecting...",
    toastGfx: (lbl) => `Graphics set to ${lbl}`,
    toastSab: (k) => `⚠️ SABOTAGE: ${k}!`,
    toastSabFixed: (k) => `✅ ${k} FIXED!`,
    roleWordCrew: "CREWMATE",
    roleWordImp: "IMPOSTOR",

    // Task Mini-Game Strings
    mg: {
      csPrompt: "SLIDE ID CARD ACROSS READER →",
      csCard: "🪪 CREW ID",
      csTip: "Drag smoothly from left to right (not too fast, not too slow!)",
      csReading: "READING MAGNETIC STRIPE...",
      csFast: "❌ TOO FAST! TRY AGAIN",
      csSlow: "❌ TOO SLOW! TRY AGAIN",
      csOk: "✅ ACCEPTED. THANK YOU!",
      csBad: "❌ BAD READ — SWIPE ALL THE WAY",
      wirePrompt: "CLICK A LEFT WIRE, THEN ITS MATCHING COLOR ON THE RIGHT",
      wireOk: "✅ WIRING RESTORED!",
      wireWrong: "❌ WRONG TERMINAL — MATCH THE COLOR!",
      wireRed: "RED", wireBlue: "BLUE", wireYel: "YEL", wirePnk: "PNK",
      dlUp: "📡 UPLOADING DATA TO HQ...",
      dlDown: "💾 DOWNLOADING SHIP FILES...",
      btnUp: "UPLOAD", btnDown: "DOWNLOAD", btnTransfer: "TRANSFERRING...",
      fuelCan: "⛽ HOLD BUTTON TO FILL GAS CAN",
      fuelEng: "🚀 HOLD BUTTON TO REFUEL ENGINE",
      fuelHold: "HOLD TO FILL",
      divertRaise: (r) => `⚡ RAISE THE ${r} POWER SLIDER TO 100%`,
      divertOut: (v) => `Power Output: ${v}%`,
      divertAccept: "⚡ CLICK THE FUSE TO ACCEPT DIVERTED POWER",
      divertFlip: "🔌 FLIP FUSE",
      srWatch: (r, t) => `WATCH SEQUENCE (${r}/${t})`,
      srRepeat: (r, t) => `REPEAT SEQUENCE (${r}/${t})`,
      srOk: "✅ REACTOR ONLINE!",
      srWrong: "❌ WRONG KEY — REPLAYING...",
      umPrompt: "CLICK NUMBERS 1 → 10 IN ORDER",
      umOk: "✅ MANIFOLDS UNLOCKED!",
      umWrong: "❌ WRONG ORDER — START AT 1!",
      astPrompt: (h, n) => `DESTROY ASTEROIDS: ${h} / ${n}`,
      scanPrompt: "🩺 MEDBAY BIOMETRIC SCAN IN PROGRESS...",
      scanTip: "Visible to nearby Crewmates & Bots (Hard-Clears you!)",
      scanStat: "Height: 3'6\" · Weight: 92 lb · Blood: O-",
      shPrompt: "🛡️ CLICK ALL RED SHIELD PANELS TO ACTIVATE",
      on: "ON", off: "OFF",
      o2Prompt: (n) => `🍃 CLICK ALL ${n} LEAVES TO VACUUM THEM OUT`,
      o2Left: (n) => `🍃 ${n} LEAVES REMAINING`,
      o2Ok: "✅ O2 FILTER CLEAN!",
      chartPrompt: (s, n) => `🧭 CLICK NAV WAYPOINT (${s}/${n})`,
      steerPrompt: "🎯 CLICK THE CENTER CROSSHAIR TO LOCK STEERING",
      garbPrompt: "🗑️ HOLD LEVER DOWN TO EJECT TRASH INTO SPACE",
      garbHold: "HOLD LEVER DOWN",
      distPrompt: (c) => `⚡ LOCK ALL 3 POWER CALIBRATORS (${c}/3)`,
      distLock: (i) => `LOCK #${i}`,
      sampPrompt: "🧪 CLICK THE ANOMALOUS RED SAMPLE TUBE",
      lightsPrompt: "💡 FLIP ALL 5 BREAKERS GREEN TO RESTORE LIGHTS",
      o2CodeNote: "TODAY'S CODE:",
      o2Enter: (s) => `ENTER CODE: ${s}`,
      o2Wrong: "❌ WRONG CODE!",
      reacHold: (h) => `☢️ HOLD HAND SCANNER — WAITING FOR 2ND CREWMATE (${h}/2)`,
      reacTip: "Stay right here! Smart Bots or teammates will rush to hold the other Reactor scanner!",
    },
  },
  zh: {
    pageTitle: "太空狼人杀 · 骷髅飞船 — Wreavo",
    backHome: "← 返回主页",
    logoPill: "太空狼人杀",
    subTitle: "骷髅飞船 · 1:1 还原版 · 智能 AI 机器人",
    gfxLabel: "画质:",
    gfx_potato: "🥔 极速",
    gfx_low: "📉 低画质",
    gfx_medium: "⚖️ 中画质",
    gfx_high: "✨ 高画质",
    gfx_extreme: "🔥 极致",
    soundOn: "🔊 音效",
    soundOff: "🔇 静音",
    crewSetup: "船员设置",
    soloOrOnline: "单人机器人 或 在线联机",
    yourName: "你的昵称",
    suitColor: "宇航服颜色",
    playNowBots: "▶ 立即开始 (智能机器人)",
    createLobby: "创建联机房间",
    roomCodePh: "输入房间码",
    joinRoom: "加入房间",
    roomCodeLbl: "房间代码",
    copy: "复制",
    leave: "离开",
    playersInLobby: "大厅玩家 (空位将自动补满智能机器人)",
    launchSkeld: "▶ 启动骷髅飞船",
    waitHost: "等待房主开始游戏...",
    botFillText: (n) => `+ 开始时自动加入 ${n} 名智能机器人`,
    youSuffix: " (你)",
    rulesTitle: "对局规则与智能机器人设置",
    rulesSub: "1:1 骷髅飞船 · 管道 · 监控 · 变形者",
    cfgTotalP: "总人数 (含机器人)",
    cfgImps: "内鬼人数",
    opt1Imp: "1 名内鬼",
    opt2Imp: "2 名内鬼 (需 7 人以上)",
    cfgWhoImp: "1号内鬼",
    cfgWhoImp2: "2号内鬼 (双内鬼生效)",
    optRandom: "随机分配 (经典)",
    optHostImp: "强制我当内鬼",
    optHostCrew: "强制我当船员",
    optForcePlayer: (n) => `指定 ${n} 当内鬼`,
    optForceBot: (n) => `指定机器人: ${n}`,
    voteCountWord: (n) => `${n} 票`,
    skipWord: "跳过",
    cfgBotIntel: "机器人智商",
    optCasual: "休闲 (轻松记忆)",
    optSmart: "聪明 (拟人推理)",
    optDetective: "神探 (敏锐核对不在场证明)",
    cfgKillCd: "击杀冷却",
    cfgKillDist: "击杀距离",
    optShort: "近",
    optMed: "中",
    optLong: "远",
    cfgSpeed: "移动速度",
    cfgTasks: "每人任务数",
    cfgCrewVis: "船员视野 (迷雾范围)",
    cfgImpVis: "内鬼视野",
    cfgShDur: "变形持续时间",
    cfgShCd: "变形冷却时间",
    cfgDisc: "讨论时间",
    cfgVote: "投票时间",
    chkShapeshifter: "🧬 变形者技能",
    chkConfirmEjects: "🛰️ 显示放逐身份",
    chkVisualTasks: "🩺 可视化任务",

    // HUD
    totalTasks: "飞船总任务进度",
    hudMapBtn: "🗺️ 地图 [Tab]",
    hudLeaveBtn: "离开",
    aliveBadge: (a, t) => `👥 ${a}/${t} 存活`,
    locRoomTag: "房间",
    locHallTag: "走廊",
    minimapTitle: "飞船小地图",
    controlsHint: "WASD 移动 · <b>E</b> 交互 · <b>R</b> 报告 · <b>Tab</b> 大地图",
    roleCrew: "🧑‍🚀 船员",
    roleImp: "🔪 内鬼",
    roleShifted: (s) => `🧬 变形中 (${s}秒)`,
    roleGhostCrew: "👻 幽灵 — 继续完成任务!",
    roleGhostImp: "👻 幽灵内鬼",
    fakeTasksHdr: "🔪 伪造任务 (混入人群与破坏):",
    actSab: "破坏",
    actShift: "变形",
    actUnshift: "解除",
    actVent: "钻管道",
    actExitVent: "出管道",
    actKill: "击杀",
    actReport: "报告",
    actUse: "使用",
    useEmergency: "紧急会议",
    useCams: "查看监控",
    useAdmin: "管理室雷达",
    useFixSab: (k) => `修复${k}`,
    sabReactorBanner: (s, h) => `☢️ 反应堆将在 ${s} 秒后熔毁 (${h}/2 掌纹仪)`,
    sabO2Banner: (s, f) => `💨 氧气将在 ${s} 秒后耗尽 (${f}/2 已修)`,
    sabLightsBanner: "💡 电力被破坏 — 快去电力室合上电闸!",
    closeBtn: "✕ 关闭",
    closeMapBtn: "✕ 关闭 [Tab]",
    exitCamsBtn: "✕ 退出监控",
    cancelBtn: "✕ 取消",
    camsTitle: "📹 监控室实时画面 (走廊红灯闪烁中)",
    shiftTitle: "🧬 变形者 — 选择伪装目标",
    mapTitleNormal: "🗺️ 骷髅飞船 — 完整地图与任务位置",
    mapTitleSab: "⚡ 内鬼破坏与封锁舱门",
    mapTitleAdmin: "🛰️ 管理室雷达 — 实时船员分布",
    sabBtnReactor: "☢️ 破坏反应堆",
    sabBtnO2: "💨 破坏氧气",
    sabBtnLights: "💡 破坏电力",
    sabBtnDoor: (r) => `🚪 关${r}门`,

    // Meeting / Splash
    meetingBodyTitle: (r, v) => `💀 在 ${r} 发现尸体 · ${v}`,
    meetingEmergTitle: (n) => `🚨 ${n} 发起了紧急会议`,
    discTimer: (s) => `讨论中: ${s}秒`,
    voteTimer: (s) => `投票倒计时: ${s}秒`,
    partnerBanner: "🔪 内鬼队友:",
    soloImpBanner: "🔪 你是单内鬼 — 隐藏身份淘汰船员",
    tagPartner: "🔪 队友",
    tagImp: "🔪 内鬼",
    tagVoted: "已投",
    tagDead: "已阵亡",
    ghostTag: " (幽灵)",
    skipVote: "⏭️ 跳过投票",
    confirmVote: "✅ 确认投票",
    qc: [
      { label: "在哪", text: "尸体在哪" },
      { label: "谁可疑", text: "有信息吗 谁可疑" },
      { label: "可能是变形", text: "可能是变形者" },
      { label: "先过吧", text: "没实锤先过吧" },
    ],
    chatPh: "和机器人聊天... 比如 '红你在哪', '蓝可疑', '过'",
    sendBtn: "发送",
    introCrew: "船员",
    introImp: "内鬼",
    introSS: " · 变形者",
    introSubImp: "破坏飞船、利用管道和变形伪装嫁祸他人，在船员做完任务前淘汰所有人！",
    introSubCrew: (n) => `我们之中有 ${n} 名内鬼。完成所有任务、看监控，并在会议里找出说谎的内鬼！`,
    ejectedTitle: (n) => (n ? `${n} 被放逐` : "无人被放逐"),
    noOneEjected: "无人被放逐。",
    crewWin: "船员胜利！",
    impWin: "内鬼胜利！",
    backToLobby: "▶ 返回大厅",
    homeBtn: "← 主页",
    toastCopied: "已复制房间码!",
    toastEnterCode: "请输入4位房间码!",
    toastReconn: "正在重新连接...",
    toastGfx: (lbl) => `画质已切换为 ${lbl}`,
    toastSab: (k) => `⚠️ 警报: ${k}!`,
    toastSabFixed: (k) => `✅ ${k}已修复!`,
    roleWordCrew: "船员",
    roleWordImp: "内鬼",
    botRenameTitle: "🎨 按颜色自定义机器人名字（方便打字）",
    botUseColors: "用颜色名",
    botResetNames: "重置默认",
    tasksTabLbl: "任务",
    settingsTitle: "游戏设置",
    toggleRadarBtn: "🗺️ 开关小地图",
    ttsOn: "🗣️ 语音朗读: 开",
    ttsOff: "🗣️ 语音朗读: 关",
    typingMsg: (n) => `${n} 正在输入...`,

    // Task Mini-Game Strings
    mg: {
      csPrompt: "请匀速向右刷卡 →",
      csCard: "🪪 船员证",
      csTip: "从左向右匀速拖动卡片（别太快也别太慢！）",
      csReading: "正在读取磁条...",
      csFast: "❌ 太快了！请重试",
      csSlow: "❌ 太慢了！请重试",
      csOk: "✅ 刷卡成功！",
      csBad: "❌ 读取失败 — 请刷到底",
      wirePrompt: "先点左侧电线，再点右侧相同颜色连接",
      wireOk: "✅ 电线已修复！",
      wireWrong: "❌ 接错了 — 请连接同色电线！",
      wireRed: "红", wireBlue: "蓝", wireYel: "黄", wirePnk: "粉",
      dlUp: "📡 正在上传数据至总部...",
      dlDown: "💾 正在下载飞船文件...",
      btnUp: "开始上传", btnDown: "开始下载", btnTransfer: "传输中...",
      fuelCan: "⛽ 按住按钮装满汽油桶",
      fuelEng: "🚀 按住按钮给引擎加油",
      fuelHold: "按住加油",
      divertRaise: (r) => `⚡ 将【${r}】的电力推杆拉到 100%`,
      divertOut: (v) => `当前电力输出: ${v}%`,
      divertAccept: "⚡ 点击开关接收分流电力",
      divertFlip: "🔌 合上开关",
      srWatch: (r, t) => `请记住亮灯顺序 (${r}/${t})`,
      srRepeat: (r, t) => `按顺序点击方块 (${r}/${t})`,
      srOk: "✅ 反应堆已启动！",
      srWrong: "❌ 点错了 — 重新演示...",
      umPrompt: "请按 1 → 10 的顺序依次点击数字",
      umOk: "✅ 反应堆面板已解锁！",
      umWrong: "❌ 顺序错了 — 请从 1 重新开始！",
      astPrompt: (h, n) => `点击击碎陨石: ${h} / ${n}`,
      scanPrompt: "🩺 正在进行医疗室生物扫描...",
      scanTip: "附近的船员和机器人都能看到光环（直接保你清白！）",
      scanStat: "身高: 106cm · 体重: 42kg · 血型: O-",
      shPrompt: "🛡️ 点击所有红色护盾面板将其开启",
      on: "开", off: "关",
      o2Prompt: (n) => `🍃 点击全部 ${n} 片树叶清理滤网`,
      o2Left: (n) => `🍃 还剩 ${n} 片树叶`,
      o2Ok: "✅ 氧气滤网已清理！",
      chartPrompt: (s, n) => `🧭 点击航线航点 (${s}/${n})`,
      steerPrompt: "🎯 点击中心准星锁定航向",
      garbPrompt: "🗑️ 按住拉杆将垃圾排入太空",
      garbHold: "按住拉杆",
      distPrompt: (c) => `⚡ 依次锁定 3 个校准器 (${c}/3)`,
      distLock: (i) => `锁定 #${i}`,
      sampPrompt: "🧪 点击异常的红色样本试管",
      lightsPrompt: "💡 把全部 5 个电闸拨至绿色恢复供电",
      o2CodeNote: "今日密码:",
      o2Enter: (s) => `输入密码: ${s}`,
      o2Wrong: "❌ 密码错误！",
      reacHold: (h) => `☢️ 按住掌纹扫描仪 — 等待另一名船员 (${h}/2)`,
      reacTip: "别走开！智能机器人或队友会赶去按住另一个掌纹仪！",
    },
  },
};

export function t(key, ...args) {
  const dict = UI_DICT[_lang] || UI_DICT.en;
  const val = dict[key] !== undefined ? dict[key] : UI_DICT.en[key];
  return typeof val === "function" ? val(...args) : val;
}

export function tMg(key, ...args) {
  const dict = (UI_DICT[_lang] || UI_DICT.en).mg;
  const val = dict[key] !== undefined ? dict[key] : UI_DICT.en.mg[key];
  return typeof val === "function" ? val(...args) : val;
}

export function tRoom(name) {
  if (!name) return "";
  if (_lang === "zh") return ROOM_ZH[name] || name;
  return name;
}

export function tCam(name) {
  if (_lang === "zh") return CAM_ZH[name] || name;
  return name;
}

export function tColor(id, fallback) {
  if (_lang === "zh") return COLOR_ZH[id] || fallback || id;
  return fallback || id;
}

export function tTaskTitle(title) {
  if (_lang === "zh") return TASK_TITLE_ZH[title] || title;
  return title;
}

export function tTaskStep(step) {
  if (!step) return "";
  if (_lang !== "zh") return step.label || "";
  const r = tRoom(step.room);
  const g = TASK_GAME_STEP_ZH[step.game] || step.label || "";
  const m = (step.label || "").match(/\(\d+\/\d+\)/);
  return `${r}: ${g}${m ? " " + m[0] : ""}`;
}

export function tSabKind(kind) {
  if (_lang === "zh") return SAB_KIND_ZH[kind] || kind;
  return (kind || "").toUpperCase();
}

export function tSabStation(label) {
  if (_lang === "zh") return SAB_STATION_ZH[label] || label;
  return label;
}

// =========================================================================
// LIVE BIDIRECTIONAL CHAT & EJECTION TRANSLATOR (ENGLISH <-> 简体中文)
// Translates ALL existing & incoming bot/human chat messages when switching!
// =========================================================================
const EN_TO_ZH_PLACES = [
  ["upper engine", "上引擎室"], ["lower engine", "下引擎室"],
  ["upper hall", "北走廊"], ["west hall", "西走廊"], ["lower hall", "南走廊"],
  ["central hall", "中央走廊"], ["weapons hall", "武器走廊"], ["east hall", "东走廊"],
  ["shields hall", "护盾走廊"], ["nav hall", "导航走廊"],
  ["cafeteria", "餐厅"], ["cafe", "餐厅"], ["electrical", "电力室"], ["elec", "电力室"],
  ["medbay", "医疗室"], ["med", "医疗室"], ["security", "监控室"], ["sec", "监控室"],
  ["reactor", "反应堆"], ["storage", "储藏室"], ["admin", "管理室"],
  ["weapons", "武器室"], ["navigation", "导航室"], ["nav", "导航室"],
  ["shields", "护盾室"], ["communications", "通讯室"], ["comms", "通讯室"],
  ["oxygen", "氧气室"], ["o2", "氧气室"], ["upper", "上引擎室"], ["lower", "下引擎室"],
  ["hallway", "走廊"], ["hall", "走廊"],
];

const EN_TO_ZH_TASKS = [
  ["inspect sample", "检测样本"], ["medbay scan", "体检扫描"], ["chart course", "规划航线"],
  ["download data", "下载数据"], ["upload data", "上传数据"], ["card swipe", "刷卡"],
  ["swipe card", "刷卡"], ["fix wiring", "接电线"], ["o2 filter", "清理氧气滤网"],
  ["unlock manifolds", "解锁面板"], ["manifolds", "解锁面板"], ["asteroids", "打陨石"],
  ["wires", "接电线"], ["fuel", "加油"], ["trash", "倒垃圾"], ["download", "下载数据"],
  ["visual task", "可视化任务"], ["visual", "可视化任务"], ["tasks", "任务"], ["task", "任务"],
];

const EN_TO_ZH_PHRASES = [
  // Multi-word idiomatic Among Us phrases first (longest match wins!)
  ["no one was ejected. (skipped)", "无人被放逐。（跳过投票）"],
  ["no one was ejected. (tie)", "无人被放逐。（平票）"],
  ["no one was ejected.", "无人被放逐。"],
  ["all impostors were ejected!", "所有内鬼已被放逐！"],
  ["crewmates completed every single task on the skeld!", "船员完成了骷髅飞船的所有任务！"],
  ["last man standing — impostors eliminated the final crewmate!", "最后一名船员倒下 — 内鬼赢得最终胜利！"],
  ["reactor meltdown!", "反应堆熔毁！"],
  ["oxygen depleted!", "氧气耗尽！"],
  ["if not", "如果不是"], ["vote me next", "下轮投我"], ["if hes crew ur getting voted next", "如果他是好人下轮出你"],
  ["if hes crew ur out next", "如果他是好人下轮出你"],
  ["could be shapeshifter", "可能是变形者"], ["has to be shapeshifter", "肯定是变形者"],
  ["gotta be shapeshifter", "肯定是变形者"], ["must be ss", "肯定是变形者"],
  ["could be ss", "可能是变形者"], ["might be ss", "可能是变形者"], ["check if its ss", "小心是变形者"],
  ["shapeshifter is on so we shouldnt auto vote without checking alibis", "这局有变形者，没核对位置前别乱投"],
  ["shapeshifter", "变形者"], ["shapeshifting", "变形"], ["shapeshift", "变形"], ["morphed", "变形"],
  ["literally watched", "亲眼看到"], ["literally saw", "亲眼看到"], ["literally passed", "刚巧碰到"],
  ["literally vented", "亲眼看到钻管道"], ["literally with me", "一直和我在一起"],
  ["literally next to me", "一直站在我旁边"], ["literally crewmate", "真是船员"],
  ["literally in", "一直在"], ["literally caught", "亲眼抓到"],
  ["did a visual task in front of me", "在我面前做了可视化任务"],
  ["did a visual task", "做了可视化任务"], ["did a visual earlier", "刚才做了可视化任务"],
  ["watched them do a visual earlier", "刚看他做了可视化任务"],
  ["hard clear", "铁好人"], ["100% cleared", "铁好人"], ["100% clear", "铁好人"],
  ["taking them off my list", "先排除嫌疑"], ["hold off on them", "先不投他"],
  ["red handed killing", "当场刀人"], ["drop a body", "刀人"], ["hop straight into a vent", "直接钻进管道"],
  ["jump in a vent", "钻管道"], ["vented", "钻管道了"], ["venting", "钻管道"], ["vent", "管道"],
  ["on cams", "在监控上看到"], ["watched cams", "看了监控"],
  ["faked a task", "做假任务"], ["faked", "假装做了"], ["task bar didnt move", "任务条没涨"],
  ["ran from the body", "从尸体旁跑开"], ["walking out of there", "从那走出来"],
  ["right before reporting", "报告前刚好"], ["right before the body got found", "发现尸体前刚好"],
  ["seconds before finding it", "发现前几秒"], ["right before", "刚才"],
  ["place was totally empty", "那里一个人都没有"], ["no one around", "周围没人"],
  ["didnt catch who did it", "没看到是谁干的"], ["didnt see anyone", "没看到人"],
  ["didnt pass anyone", "没碰到人"], ["didnt see u", "没看到你"], ["didnt see", "没看到"],
  ["where was everybody at?", "大家刚才都在哪？"], ["where was everyone", "大家都在哪"],
  ["where were u", "你刚才在哪"], ["where was the body", "尸体在哪"], ["where?", "在哪？"],
  ["anyone around there?", "附近有人吗？"], ["anyone got info?", "大家有信息吗？"],
  ["anyone got actual leads?", "有人有线索吗？"], ["anyone else see", "还有人看到"],
  ["anyone actually see who did it?", "有人看到是谁干的吗？"], ["any info?", "有信息吗？"],
  ["who was in", "谁在"], ["who sus", "谁可疑"], ["who did it", "谁干的"],
  ["what were u doing around", "你刚才在干嘛"], ["what were u doing in", "你刚才在干嘛"],
  ["i was solo in", "我一个人在"], ["i was over in", "我一直在"], ["i was all the way over in", "我一直在很远的"],
  ["i was literally in", "我一直在"], ["i was working in", "我一直在忙着"], ["i was doing", "我刚才在做"],
  ["i was in", "我刚才在"], ["was doing", "刚才在做"], ["was finishing", "刚做完"], ["was over in", "一直在"],
  ["been stuck on", "一直在做"], ["been in", "一直在"], ["just finished", "刚做完"],
  ["nowhere near", "离得很远"], ["the whole time", "全程"], ["not long ago", "不久前"],
  ["crossed paths with", "路上碰到"], ["passed each other near", "擦肩而过在"],
  ["i can vouch for", "我可以保"], ["vouching for", "保"], ["vouch for", "保"],
  ["me and", "我和"], ["were together in", "一直待在"], ["with me in", "和我待在"], ["with me", "和我一起"],
  ["u were not with me", "你刚才没跟我一起"], ["you were not with me", "你刚才没跟我一起"],
  ["ur lying", "你在说谎"], ["youre lying", "你在说谎"], ["thats cap", "纯属瞎说"], ["making stuff up", "胡编乱造"],
  ["might be selfing", "可能是自刀"], ["self report", "自刀"],
  ["that actually lines up", "时间线对得上"], ["backing", "支持"], ["trusting u", "信你"],
  ["solid enough for me", "这证据够实锤了"], ["sounds pretty damning for", "听起来很实锤"],
  ["no vouch either", "也没人保"], ["keeping an eye on", "先盯着点"],
  ["not enough to eject yet", "证据还不够放逐"], ["honestly no hard proof yet", "目前确实还没实锤"],
  ["feels risky to vote blind", "盲投风险太大"], ["stay grouped next round", "下轮大家抱团走"],
  ["stay paired up next round", "下轮两两抱团走"],
  ["im locking in", "我锁票投"], ["im voting", "我投"], ["voting", "投"], ["vote", "投"],
  ["im leaning", "我倾向投"], ["leaning", "倾向投"], ["lowkey leaning", "有点倾向投"],
  ["im skipping", "我跳过"], ["im down to skip", "同意跳过"], ["aight skipping", "行我跳过"],
  ["lets skip and", "先跳过然后"], ["looks like a skip unless someone has proof", "没实锤感觉先过"],
  ["dont skip", "别跳过"], ["skip?", "先过？"], ["skip", "跳过"],
  ["body is in", "尸体在"], ["body was in", "尸体在"], ["body in", "尸体在"],
  ["found", "发现了"], ["dead in", "死在"], ["killed", "刀了"], ["kill", "刀人"],
  ["scanned in", "扫描了在"], ["scanned", "扫描了"], ["is safe", "是好人"], ["safe", "安全"],
  ["impostor", "内鬼"], ["crewmate", "船员"], ["crew", "船员"],
  ["kinda sus", "有点可疑"], ["pretty shaky", "很可疑"], ["sus", "可疑"],
  ["why me", "为什么是我"], ["why", "为什么"], ["cuz", "因为"], ["because", "因为"],
  ["proof?", "有证据吗？"], ["proof", "证据"], ["i saw", "我看到"], ["saw", "看到"],
  ["passed", "路过碰到"], ["over by", "在附近"], ["over in", "在"], ["near", "附近"],
  ["wasnt even near", "根本没去过"], ["wasnt near", "没去过"], ["not", "不是"],
  ["wait hold on", "等等"], ["wait pause", "等等"], ["wait stop", "等等"], ["hold up", "等等"],
  ["hold on", "等等"], ["wait", "等等"], ["alright bet", "行"], ["aight bet", "行"],
  ["oh yeah", "对"], ["oh word", "好的"], ["yeah true", "确实"], ["yeah facts", "没错"],
  ["yeah", "对"], ["nah", "不"], ["bro", "兄弟"], ["yo", "喂"], ["ngl", "说实话"], ["tbh", "说实话"],
  ["fyi", "说一下"], ["rn", "现在"], ["ask", "你可以问"], ["they saw me", "他看到我了"],
  ["everyone drop where u were", "大家报下位置"], ["nobody stands out yet", "暂时没啥明显嫌疑人"],
  ["called button", "按紧急按钮了"], ["emergency", "紧急会议"],
  ["eyeing", "盯着"], ["doing", "做"], ["in", "在"],
];

const ZH_TO_EN_PHRASES = [
  ["无人被放逐。（跳过投票）", "no one was ejected. (skipped)"],
  ["无人被放逐。（平票）", "no one was ejected. (tie)"],
  ["无人被放逐。", "no one was ejected."],
  ["所有内鬼已被放逐！", "all impostors were ejected!"],
  ["船员完成了骷髅飞船的所有任务！", "crewmates completed every task!"],
  ["最后一名船员倒下 — 内鬼赢得最终胜利！", "last man standing — impostors eliminated the final crewmate!"],
  ["上引擎室", "upper engine"], ["下引擎室", "lower engine"],
  ["北走廊", "upper hall"], ["西走廊", "west hall"], ["南走廊", "lower hall"],
  ["中央走廊", "central hall"], ["武器走廊", "weapons hall"], ["东走廊", "east hall"],
  ["护盾走廊", "shields hall"], ["导航走廊", "nav hall"],
  ["餐厅", "cafe"], ["电力室", "elec"], ["医疗室", "medbay"], ["监控室", "sec"],
  ["反应堆", "reactor"], ["储藏室", "storage"], ["管理室", "admin"],
  ["武器室", "weapons"], ["导航室", "nav"], ["护盾室", "shields"],
  ["通讯室", "comms"], ["氧气室", "o2"], ["走廊", "hall"],
  ["清理氧气滤网", "o2 filter"], ["检测样本", "inspect sample"], ["给引擎加油", "fuel"],
  ["下载数据", "download"], ["规划航线", "chart course"], ["解锁面板", "manifolds"],
  ["接电线", "wires"], ["打陨石", "asteroids"], ["开护盾", "shields"],
  ["刷卡", "card swipe"], ["看监控", "cams"], ["加油", "fuel"], ["做任务", "doing tasks"],
  ["可视化任务", "visual task"], ["变形者", "shapeshifter"], ["钻管道了", "vented"],
  ["钻管道", "vent"], ["跳管道", "vented"], ["刀人", "kill"], ["自刀", "self report"],
  ["尸体在", "body in "], ["发现尸体前看到你在", "saw u before body near "],
  ["没实锤先过吧", "no hard proof yet, skip?"], ["信息不够，我先跳过", "not enough info, skipping"],
  ["同意，信息不够先跳过吧", "agreed, not enough info lets skip"],
  ["同意，信息不够先过吧", "agreed, not enough info lets skip"],
  ["没实锤别乱投，下轮抱团走", "dont vote blind without proof, group up next round"],
  ["信息还不够，先过吧", "not enough info yet, skip"],
  ["我一直在", "i was in "], ["我一个人在", "i was solo in "], ["我刚才在", "i was in "],
  ["我在", "i was in "], ["一直和我待在", "was with me in "], ["一直在", "was in "],
  ["路过", "passed "], ["碰到", " met "], ["看到", " saw "], ["见过", " saw "],
  ["实锤", "hard proof on "], ["直接投", "vote "], ["我跟投", "voting "], ["我投", "im voting "],
  ["先跳过", "skip"], ["先过", "skip"], ["跳过", "skip"],
  ["铁好人", "hard cleared"], ["是好人", "is safe"], ["不是内鬼", "was not an impostor"],
  ["是内鬼", "was an impostor"], ["内鬼", "impostor"], ["船员", "crewmate"],
  ["有点可疑", " kinda sus"], ["可疑", " sus"], ["有信息吗", "any info?"],
  ["谁可疑", "who sus"], ["尸体在哪", "where was the body"], ["在哪", "where"],
  ["为什么", "why"], ["因为我", "cuz i "], ["因为", "cuz "],
  ["可能是", "might be "], ["肯定是", "has to be "], ["等等", "wait"],
  ["真不是我", "its really not me"], ["不是我", "not me"], ["别投错", "dont vote wrong"],
  ["保一下", "vouching for "], ["周围没人", "nobody around"], ["附近有人吗", "anyone nearby?"],
  ["附近", " nearby"], ["，", ", "], ["。", "."], ["？", "?"], ["！", "!"],
];

function _replaceWordSafe(str, src, dst) {
  const esc = src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![a-z0-9])${esc}(?![a-z0-9])`, "gi");
  return str.replace(re, dst);
}

export function translateChatText(text, targetLang = _lang) {
  if (!text || typeof text !== "string") return "";
  const hasCjk = /[\u4e00-\u9fff]/.test(text);

  if (targetLang === "zh") {
    if (hasCjk) return text;
    // Special pattern: "<Name> was [not ]An Impostor. (<N> Impostor(s) remain(s))"
    const ejM = text.match(/^(.+?)\s+was\s+(not\s+)?An Impostor\.\s*\((\d+)\s+Impostors?\s+remains?\)$/i);
    if (ejM) {
      return `${ejM[1]} ${ejM[2] ? "不是内鬼" : "是内鬼"}。（还剩 ${ejM[3]} 名内鬼）`;
    }
    const outM = text.match(/^Impostors outnumbered the remaining Crewmates \((\d+) vs (\d+)\)!$/i);
    if (outM) {
      return `内鬼人数压倒了剩余船员 (${outM[1]} 比 ${outM[2]})！`;
    }
    let out = text;
    for (const [en, zh] of EN_TO_ZH_PHRASES) out = _replaceWordSafe(out, en, zh);
    for (const [en, zh] of EN_TO_ZH_PLACES) out = _replaceWordSafe(out, en, zh);
    for (const [en, zh] of EN_TO_ZH_TASKS) out = _replaceWordSafe(out, en, zh);
    for (const [cid, czh] of Object.entries(COLOR_ZH)) out = _replaceWordSafe(out, cid, czh);
    return out.replace(/\s{2,}/g, " ").trim();
  }

  // Target is English ("en")
  if (!hasCjk) return text;
  const ejZh = text.match(/^(.+?)\s*(不是内鬼|是内鬼)。(?:（还剩\s*(\d+)\s*名内鬼）)?$/);
  if (ejZh) {
    const rem = ejZh[3] ? ` (${ejZh[3]} Impostor${ejZh[3] === "1" ? "" : "s"} remain${ejZh[3] === "1" ? "s" : ""})` : "";
    return `${ejZh[1]} was ${ejZh[2] === "是内鬼" ? "An Impostor" : "not An Impostor"}.${rem}`;
  }
  let out = text;
  for (const [zh, en] of ZH_TO_EN_PHRASES) {
    if (out.includes(zh)) out = out.split(zh).join(en);
  }
  for (const [cid, czh] of Object.entries(COLOR_ZH)) {
    if (out.includes(czh)) out = out.split(czh).join(cid);
  }
  return out.replace(/\s{2,}/g, " ").trim();
}
