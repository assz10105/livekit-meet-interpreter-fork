/**
 * 台灣繁體中文（zh-TW）字串表 — LiveKit 可見 UI。
 * 新增可見文字時優先在此集中定義，避免散落硬編碼。
 *
 * 命名說明：使用者可見品牌一律稱作 `LiveKit`（不再加 Meet）。
 * 技術目錄、上游 repo、官方頁面（LiveKit Components / Cloud / Server）等仍保留原名。
 */
export const zhTW = {
  meta: {
    titleDefault: 'LiveKit | 以 LiveKit 開源專案打造的會議應用',
    titleTemplate: '%s',
    description:
      'LiveKit 是開源 WebRTC 專案，提供建置可擴充即時音訊／視訊體驗所需的一切。',
    siteName: 'LiveKit',
  },

  common: {
    loading: '載入中…',
    close: '關閉',
    start: '開始',
    stop: '停止',
    enable: '啟用',
    disable: '停用',
    none: '無',
    blur: '模糊',
  },

  home: {
    heroLine1: '以',
    heroComponents: 'LiveKit Components',
    heroLine2: '、',
    heroCloud: 'LiveKit Cloud',
    heroLine3: '與 Next.js 打造的開源視訊會議應用。',
    tabDemo: '示範',
    tabCustom: '自訂連線',
    footerHosted: '託管於',
    footerSource: '。原始碼見',
    footerGithub: 'GitHub',
    footerEnd: '。',
    demoIntro: '使用我們的線上示範專案，免費體驗 LiveKit 會議。',
    startMeeting: '開始會議',
    e2eeLabel: '啟用端對端加密',
    passphrase: '密語',
    customIntro:
      '使用 LiveKit Cloud 或 LiveKit Server 的自架伺服器，以自訂伺服器連線 LiveKit。',
    serverUrlPlaceholder: 'LiveKit 伺服器網址：wss://*.livekit.cloud',
    tokenPlaceholder: 'Token',
    connect: '連線',
    /** 首頁標誌圖 `alt`（品牌名稱） */
    logoAlt: 'LiveKit',
  },

  customPage: {
    missingUrl: '缺少 LiveKit URL',
    missingToken: '缺少 LiveKit token',
    invalidCodecPrefix: '無效的編解碼器；若指定必須為下列之一：',
  },

  room: {
    preJoinJoin: '加入會議',
    preJoinMic: '麥克風',
    preJoinCam: '攝影機',
    preJoinUsername: '顯示名稱',
    /** PreJoin 暱稱欄位旁提示（已可自訂；說明會自動帶入登入帳號顯示名） */
    preJoinDisplayNameHint: (loginDisplayName: string) =>
      `會議顯示名稱可自訂，預設使用登入名稱「${loginDisplayName}」。最多 40 字。`,
    e2eeUnsupported:
      '您正嘗試加入已加密的會議，但瀏覽器不支援此功能。請更新至最新版本後再試一次。',
    unexpectedError: (detail: string) =>
      `發生未預期的錯誤，請查看主控台記錄以取得詳情：${detail}`,
    encryptionError: (detail: string) =>
      `發生未預期的加密錯誤，請查看主控台記錄以取得詳情：${detail}`,
    lowPowerMode: '已啟用低耗電模式',
    deviceNotFound:
      '找不到麥克風或攝影機裝置。可能是這台電腦沒有實體輸入裝置（常見於 Hyper-V／RDP 沒共享麥克風時）。仍可加入會議聽取與看字幕；要說話請改用有麥克風的裝置或啟用 Hyper-V／RDP 麥克風重導。',
    devicePermissionDenied:
      '瀏覽器尚未取得麥克風或攝影機權限。請在網址列點麥克風圖示授權後重新整理。',
    deviceInUse:
      '麥克風或攝影機已被其他應用程式占用，請先關閉其他通話／錄音軟體再重試。',
    deviceWarningDismiss: '我知道了',
  },

  /** 連線狀態 toast（對應 LiveKit `ConnectionStateToast` 可見狀態） */
  connectionToast: {
    reconnecting: '重新連線中',
    signalReconnecting: '訊號重新連線中',
    connecting: '連線中',
    disconnected: '已離線',
  },

  conference: {
    microphone: '麥克風',
    camera: '攝影機',
    shareScreen: '螢幕分享',
    stopScreenShare: '停止螢幕分享',
    chat: '聊天',
    settings: '設定',
    leave: '離開',
    chatTitle: '訊息',
    chatPlaceholder: '輸入訊息…',
    chatSend: '送出',
    startAudioLabel: '點此允許播放音訊',
  },

  recording: {
    toastRecording: '此會議正在錄影',
  },

  settingsMenu: {
    tabMedia: '媒體裝置',
    tabRecording: '錄影',
    headingCamera: '攝影機',
    headingMicrophone: '麥克風',
    headingSpeaker: '喇叭與耳機',
    audioOutput: '音訊輸出',
    recordMeeting: '錄製會議',
    recordingActive: '此會議目前正在錄影',
    recordingInactive: '此會議目前沒有進行中的錄影',
    recordingButtonStart: '開始錄影',
    recordingButtonStop: '停止錄影',
    recordingNoEndpoint: '未指定錄影端點',
    recordingE2eeUnsupported: '目前不支援錄製已加密的會議',
    recordingRequestError: '處理錄影請求時發生錯誤，請檢查伺服器記錄：',
  },

  cameraSettings: {
    backgroundEffects: '背景效果',
    presetDesk: '書桌',
    presetNature: '自然',
  },

  microphoneSettings: {
    noiseCancellationToggle: (enabled: boolean) =>
      `${enabled ? '停用' : '啟用'}強化降噪`,
  },
} as const;

export type ZhTwStrings = typeof zhTW;
