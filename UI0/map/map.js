// このファイルは地図画面の位置取得、表示切替、記録操作、関連 API 通信を統括する。
// 地図本体と、後続の表示更新で使う主要 DOM 参照を先に束ねておく。
const map = L.map("map", { zoomControl: true }).setView([35.681236, 139.767125], 13);
const mapLayoutEl = document.getElementById("map-layout");
const mapRowEl = document.querySelector(".map-row");
const appBarSpacerEl = document.querySelector(".app-bar-spacer");
const coordsEl = document.getElementById("coords");
const rawCoordsEl = document.getElementById("raw-coords");
const lastUpdatedEl = document.getElementById("last-updated");
const gpsIndicatorEl = document.getElementById("gps-indicator");
const mapControlsPanelEl = document.getElementById("map-controls-panel");
const mapControlsHandleEl = document.getElementById("map-controls-handle");
const mapControlsHandleLabelEl = document.getElementById("map-controls-handle-label");
const mapControlsHandleIconEl = document.getElementById("map-controls-handle-icon");
const recordActionBtn = document.getElementById("record-action-btn");
const recordActionIconEl = document.getElementById("record-action-icon");
const recordActionTextEl = document.getElementById("record-action-text");
const pauseActionBtn = document.getElementById("pause-action-btn");
const pauseActionIconEl = document.getElementById("pause-action-icon");
const pauseActionTextEl = document.getElementById("pause-action-text");
const toggleShowMapInfoBtn = document.getElementById("toggle-show-map-info");
const toggleCenterCurrentBtn = document.getElementById("toggle-center-current");
const osmLoadingOverlayEl = document.getElementById("osm-loading-overlay");
const recordsLoadingOverlayEl = document.getElementById("records-loading-overlay");
const safetyConfirmModalEl = document.getElementById("safety-confirm-modal");
const safetyConfirmAcceptBtn = document.getElementById("safety-confirm-accept");
const safetyConfirmRejectBtn = document.getElementById("safety-confirm-reject");
const traceConfirmModalEl = document.getElementById("trace-confirm-modal");
const traceConfirmTitleEl = document.getElementById("trace-confirm-title");
const traceConfirmMapEl = document.getElementById("trace-confirm-map");
const traceConfirmOkBtn = document.getElementById("trace-confirm-ok");
const traceConfirmCancelBtn = document.getElementById("trace-confirm-cancel");
const traceTagPanelEl = document.getElementById("trace-tag-panel");
const traceTagSearchEl = document.getElementById("trace-tag-search");
const traceTagSelectedEl = document.getElementById("trace-tag-selected");
const traceTagListEl = document.getElementById("trace-tag-list");
const traceTagErrorEl = document.getElementById("trace-tag-error");
const traceMemoPanelEl = document.getElementById("trace-memo-panel");
const traceMemoInputEl = document.getElementById("trace-memo-input");
const recordToggleCardEls = Array.from(document.querySelectorAll(".record-toggle-card"));
const authTokenApi = window.AuthToken || null;
const clientLogApi = window.ClientLogs || null;
// UI0の通常記録はブラウザ側マッチャーだけで完結する。
const browserOsmMatcher = window.StepByOsmMatcher
  ? new window.StepByOsmMatcher.BrowserMatcher({ fetcher: authFetch, radiusMeters: 1000 })
  : null;
let recordUploadQueue = null;
let osmRevertQueue = null;
let lastNetworkPrefetchAt = 0;
let lastMapDataDownloadCenter = null;
let osmTactileLoadAbortController = null;
let osmTactileViewportRefreshTimer = null;
let osmTileApiUnavailable = false;
let osmTileLegacyFallbackStarted = false;
let osmTileLoader = null;
let osmTileViewportReady = false;
const MAP_DATA_REFRESH_DISTANCE_METERS = 650;
const OSM_DISPLAY_RADIUS_KM = 10;
// 中心付近を先に描画し、広い範囲は地図操作を妨げず後から追加する。
const OSM_DISPLAY_PROGRESSIVE_RADII_KM = [1, OSM_DISPLAY_RADIUS_KM];
const OSM_DISPLAY_CACHE_KEY = "osmTactileDisplayCache.v1";
const OSM_DISPLAY_CACHE_MAX_AGE_MS = 30 * 60 * 1000;
const OSM_DISPLAY_CACHE_MAX_CENTER_DISTANCE_METERS = 2000;

// 多言語メッセージは画面内のモーダルや操作補助で共通利用する。
const SAFETY_CONFIRM_TEXT = {
  ja: {
    invalidSelection: "この選択は無効です",
  },
  en: {
    invalidSelection: "This choice is invalid.",
  },
  hi: {
    invalidSelection: "यह चयन अमान्य है।",
  },
};

// 認証付き API 呼び出しやクライアントログ送信の薄いラッパーを定義する。
function authFetch(input, init) {
  if (authTokenApi && typeof authTokenApi.authFetch === "function") {
    return authTokenApi.authFetch(input, init);
  }
  return fetch(input, init);
}

// 外部signal（画面移動・再検索）と通信タイムアウトを1つのfetchへまとめる。
// AbortSignal.anyに未対応の端末でも動くようAbortControllerで橋渡しする。
function fetchWithTimeout(fetcher, input, init = {}, timeoutMs = 30000, externalSignal = null) {
  const controller = new AbortController();
  const abortFromExternal = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", abortFromExternal, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetcher(input, { ...init, signal: controller.signal })
    .finally(() => {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener("abort", abortFromExternal);
    });
}

function clearAccessToken() {
  if (authTokenApi && typeof authTokenApi.clearAccessToken === "function") {
    authTokenApi.clearAccessToken();
  }
}

function logMapEvent(event, extra) {
  if (!clientLogApi || typeof clientLogApi.logEvent !== "function") {
    return;
  }
  void clientLogApi.logEvent({
    category: (extra && extra.category) || "api",
    event,
    level: (extra && extra.level) || "info",
    path: extra && extra.path ? extra.path : "",
    method: extra && extra.method ? extra.method : "",
    status: extra && Number.isFinite(extra.status) ? extra.status : null,
    message: extra && extra.message ? extra.message : "",
    meta: extra && extra.meta ? extra.meta : null,
  });
}

function bindToggleCards() {
  recordToggleCardEls.forEach((cardEl) => {
    const inputEl = cardEl.querySelector(".record-toggle-input");
    if (!inputEl) {
      return;
    }

    cardEl.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") {
        return;
      }
      event.preventDefault();
      inputEl.checked = !inputEl.checked;
      inputEl.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });
}

function getCurrentLanguage() {
  const lang = String(document.documentElement && document.documentElement.lang || "").trim().toLowerCase();
  if (!lang) {
    return "ja";
  }
  if (lang.startsWith("en")) {
    return "en";
  }
  if (lang.startsWith("hi")) {
    return "hi";
  }
  return "ja";
}

const TRACE_TAG_TEXT = {
  ja: {
    noSelection: "未選択",
    noMatch: "一致するタグがありません",
    addTagFailed: "タグの追加に失敗しました。時間をおいて再度お試しください。",
    requiredForPro: "タグを追加してください",
    publicScope: "OSM公開対象",
    privateScope: "本人のみ表示",
  },
  en: {
    noSelection: "None selected",
    noMatch: "No matching tags",
    addTagFailed: "Failed to add tag. Please try again later.",
    requiredForPro: "Please add at least one tag.",
    publicScope: "Published to OSM",
    privateScope: "Visible only to you",
  },
  hi: {
    noSelection: "कोई चयन नहीं",
    noMatch: "कोई मिलते-जुलते टैग नहीं",
    addTagFailed: "टैग जोड़ने में विफल। कृपया बाद में फिर प्रयास करें।",
    requiredForPro: "タグを追加してください",
    publicScope: "OSM पर प्रकाशित",
    privateScope: "केवल आपको दिखाई देगा",
  },
};

const TRACE_CONFIRM_TEXT = {
  ja: {
    memoSaveFailed: "メモの保存に失敗しました。メモなしで記録は保存されています。",
  },
  en: {
    memoSaveFailed: "Failed to save the memo. The record was saved without the memo.",
  },
  hi: {
    memoSaveFailed: "मेमो सहेजने में विफल रहा। रिकॉर्ड मेमो के बिना सहेजा गया है।",
  },
};

function getTraceTagText() {
  const language = getCurrentLanguage();
  return TRACE_TAG_TEXT[language] || TRACE_TAG_TEXT.ja;
}

function getTraceConfirmText() {
  const language = getCurrentLanguage();
  return TRACE_CONFIRM_TEXT[language] || TRACE_CONFIRM_TEXT.ja;
}

function getSafetyConfirmText() {
  const language = getCurrentLanguage();
  return SAFETY_CONFIRM_TEXT[language] || SAFETY_CONFIRM_TEXT.ja;
}

// 起動直後に表示する安全確認モーダルの開閉をまとめて扱う。
function hideSafetyConfirmModal() {
  if (!safetyConfirmModalEl) {
    return;
  }
  safetyConfirmModalEl.classList.add("hidden");
  safetyConfirmModalEl.setAttribute("aria-hidden", "true");
}

function showSafetyConfirmModal() {
  if (!safetyConfirmModalEl) {
    return;
  }
  safetyConfirmModalEl.classList.remove("hidden");
  safetyConfirmModalEl.removeAttribute("aria-hidden");
  if (safetyConfirmAcceptBtn) {
    window.setTimeout(() => safetyConfirmAcceptBtn.focus(), 0);
  }
}

const SAFETY_CONFIRM_ACCEPTED_KEY = "safetyConfirmAccepted.v1";

function initSafetyConfirmModal() {
  if (!safetyConfirmModalEl || !safetyConfirmAcceptBtn || !safetyConfirmRejectBtn) {
    return;
  }

  // 同一セッション内で一度「はい」を押したら、画面遷移で戻ってきたときには再表示しない。
  // ブラウザタブ/PWAウィンドウを閉じて再起動するとsessionStorageがクリアされ、再表示される。
  let acceptedThisSession = false;
  try {
    acceptedThisSession = sessionStorage.getItem(SAFETY_CONFIRM_ACCEPTED_KEY) === "1";
  } catch (e) {}

  safetyConfirmAcceptBtn.addEventListener("click", () => {
    try {
      sessionStorage.setItem(SAFETY_CONFIRM_ACCEPTED_KEY, "1");
    } catch (e) {}
    hideSafetyConfirmModal();
    if (window.StepByChangelog && typeof window.StepByChangelog.showLatest === "function") {
      window.StepByChangelog.showLatest();
    }
  });

  safetyConfirmRejectBtn.addEventListener("click", () => {
    const lang = getCurrentLanguage();
    const targetPath = lang === "en"
      ? "/map/exit_notice_en.html"
      : (lang === "hi" ? "/map/exit_notice_hi.html" : "/map/exit_notice.html");
    window.location.replace(AppPath.toApp(targetPath));
  });

  hideSafetyConfirmModal();

  if (acceptedThisSession) {
    if (window.StepByChangelog && typeof window.StepByChangelog.showLatest === "function") {
      window.StepByChangelog.showLatest();
    }
    return;
  }

  window.addEventListener("ui2:splash-finished", () => {
    showSafetyConfirmModal();
  }, { once: true });

  if (!document.getElementById("splash")) {
    showSafetyConfirmModal();
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// 記録済み点字ブロックのカード表示で使う文言と描画補助をここからまとめる。
const TACTILE_SESSION_TEXT = {
  ja: {
    title: "点字ブロック記録",
    loading: "読み込み中...",
    sessionId: "session_id",
    tags: "タグ",
    memo: "ひとことメモ",
    memoEmpty: "まだテキストが入力されていません",
    memoEdit: "メモを編集",
    memoPrompt: "ひとことメモを入力してください",
    memoSaveFailed: "ひとことメモの保存に失敗しました。",
    selfLabel: "あなた",
    delete: "削除",
    stepByOnly: "StepByで公開中",
    privateRecord: "非公開",
    osmPublished: "OSM公開済み",
    deleteStepBy: "StepByから削除",
    deleteOsm: "OSM公開を取り消して削除",
    deleteOsmConfirm: "この点字ブロックのOSM公開を取り消し、StepByからも削除しますか？",
    deleteConfirm: "本当にこの点字ブロックを削除してよろしいですか？",
    deleteFailed: "点字ブロックの削除に失敗しました。",
    noTags: "タグなし",
    unknownUser: "不明",
    unknownTime: "不明",
    notFound: "記録情報が見つかりませんでした",
    fetchFailed: "記録情報の取得に失敗しました",
  },
  en: {
    title: "Tactile Block Record",
    loading: "Loading...",
    sessionId: "session_id",
    tags: "Tags",
    memo: "Short memo",
    memoEmpty: "No text has been entered yet",
    memoEdit: "Edit memo",
    memoPrompt: "Enter a short memo",
    memoSaveFailed: "Failed to save the short memo.",
    selfLabel: "You",
    delete: "Delete",
    stepByOnly: "Public on StepBy",
    privateRecord: "Private",
    osmPublished: "Published to OSM",
    deleteStepBy: "Delete from StepBy",
    deleteOsm: "Revert OSM publication and delete",
    deleteOsmConfirm: "Revert this tactile block from OSM and delete it from StepBy?",
    deleteConfirm: "Are you sure you want to delete this tactile block?",
    deleteFailed: "Failed to delete the tactile block.",
    noTags: "No tags",
    unknownUser: "Unknown",
    unknownTime: "Unknown",
    notFound: "Record information was not found",
    fetchFailed: "Failed to load record information",
  },
  hi: {
    title: "टैक्टाइल ब्लॉक रिकॉर्ड",
    loading: "लोड हो रहा है...",
    sessionId: "session_id",
    tags: "टैग",
    memo: "छोटा मेमो",
    memoEmpty: "अभी तक कोई टेक्स्ट दर्ज नहीं किया गया है",
    memoEdit: "मेमो संपादित करें",
    memoPrompt: "छोटा मेमो दर्ज करें",
    memoSaveFailed: "छोटा मेमो सहेजने में विफल रहा।",
    selfLabel: "आप",
    delete: "हटाएं",
    stepByOnly: "StepBy पर सार्वजनिक",
    privateRecord: "निजी",
    osmPublished: "OSM पर प्रकाशित",
    deleteStepBy: "StepBy से हटाएं",
    deleteOsm: "OSM प्रकाशन वापस लेकर हटाएं",
    deleteOsmConfirm: "क्या इस टैक्टाइल ब्लॉक का OSM प्रकाशन वापस लेकर इसे StepBy से भी हटाना है?",
    deleteConfirm: "क्या आप वाकई इस टैक्टाइल ब्लॉक को हटाना चाहते हैं?",
    deleteFailed: "टैक्टाइल ब्लॉक हटाने में विफल रहा।",
    noTags: "कोई टैग नहीं",
    unknownUser: "अज्ञात",
    unknownTime: "अज्ञात",
    notFound: "रिकॉर्ड जानकारी नहीं मिली",
    fetchFailed: "रिकॉर्ड जानकारी लाने में विफल",
  },
};

function getTactileSessionText() {
  const language = getCurrentLanguage();
  return TACTILE_SESSION_TEXT[language] || TACTILE_SESSION_TEXT.ja;
}

function formatTactileSessionDate(dateRaw) {
  const text = getTactileSessionText();
  const date = new Date(dateRaw);
  if (Number.isNaN(date.getTime())) {
    return text.unknownTime;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${y}/${m}/${d} ${hh}:${mm}`;
}

function normalizeAppAssetUrl(url) {
  if (typeof url !== "string" || !url.trim()) {
    return "";
  }
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) {
    return url;
  }
  return AppPath.toApiAsset(url.startsWith("/") ? url : `/${url}`);
}

function buildTactileSessionTagsHtml(tags) {
  const text = getTactileSessionText();
  if (!Array.isArray(tags) || tags.length < 1) {
    return `<span style="color:#8A9BB0;font-size:11px">${escapeHtml(text.noTags)}</span>`;
  }
  return tags
    .map((tag) => {
      const label = escapeHtml(tag);
      if (!label) {
        return "";
      }
      return `<span style="display:inline-flex;align-items:center;gap:4px;background:rgba(46,158,143,0.12);color:#1a7a6e;padding:4px 9px;border-radius:12px;font-size:11px;font-weight:600;margin:2px 2px 2px 0"><span aria-hidden="true">#</span>${label}</span>`;
    })
    .join("");
}

function buildTactileSessionUsername(sessionInfo, ownerUserId = null) {
  const text = getTactileSessionText();
  const username = sessionInfo && sessionInfo.username ? String(sessionInfo.username) : text.unknownUser;
  const normalizedOwnerUserId = Number(ownerUserId);
  const isOwnRecord = Number.isFinite(normalizedOwnerUserId)
    && Number.isFinite(currentUserId)
    && normalizedOwnerUserId === currentUserId;
  return isOwnRecord ? `${username} (${text.selfLabel})` : username;
}

function isOwnTactileSession(ownerUserId = null) {
  const normalizedOwnerUserId = Number(ownerUserId);
  return Number.isFinite(normalizedOwnerUserId)
    && Number.isFinite(currentUserId)
    && normalizedOwnerUserId === currentUserId;
}

function buildTactileSessionPopupHtml(sessionId, sessionInfo, { loading = false, error = "", ownerUserId = null } = {}) {
  const text = getTactileSessionText();
  if (loading) {
    return `
      <div style="font-family:'Noto Sans JP',sans-serif;min-width:220px;max-width:280px">
        <div style="font-size:12px;font-weight:700;color:#1a3a3a;margin-bottom:8px">${escapeHtml(text.title)}</div>
        <div style="font-size:12px;color:#5A6B7C">${escapeHtml(text.loading)}</div>
      </div>`;
  }

  if (error) {
    return `
      <div style="font-family:'Noto Sans JP',sans-serif;min-width:220px;max-width:280px">
        <div style="font-size:12px;font-weight:700;color:#1a3a3a;margin-bottom:8px">${escapeHtml(text.title)}</div>
        <div style="font-size:11px;color:#8A9BB0;margin-bottom:8px">${escapeHtml(text.sessionId)}: ${escapeHtml(sessionId)}</div>
        <div style="font-size:12px;color:#d64545">${escapeHtml(error)}</div>
      </div>`;
  }

  const username = escapeHtml(buildTactileSessionUsername(sessionInfo, ownerUserId));
  const createdAt = escapeHtml(formatTactileSessionDate(sessionInfo && sessionInfo.createdAt));
  const effectiveSessionId = escapeHtml(sessionInfo && sessionInfo.sessionId ? sessionInfo.sessionId : sessionId);
  const iconUrl = normalizeAppAssetUrl(sessionInfo && sessionInfo.iconUrl);
  const fallbackIconUrl = escapeHtml(window.location.origin + AppPath.toApp("/assets/account_default.png"));
  const iconSrc = escapeHtml(iconUrl || window.location.origin + AppPath.toApp("/assets/account_default.png"));

  return `
    <div style="font-family:'Noto Sans JP',sans-serif;min-width:220px;max-width:280px">
      <div style="font-size:12px;font-weight:700;color:#1a3a3a;margin-bottom:10px">${escapeHtml(text.title)}</div>
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
        <img src="${iconSrc}" alt="${username}" style="width:44px;height:44px;border-radius:50%;object-fit:cover;border:2px solid rgba(46,158,143,0.18)" onerror="this.onerror=null;this.src='${fallbackIconUrl}'">
        <div style="min-width:0">
          <div style="font-size:14px;font-weight:700;color:#1A2B3C;line-height:1.4">${username}</div>
          <div style="font-size:11px;color:#8A9BB0;margin-top:2px">${escapeHtml(text.sessionId)}: ${effectiveSessionId}</div>
        </div>
      </div>
      <div style="font-size:12px;color:#5A6B7C;margin-bottom:8px">${createdAt}</div>
      <div>
        <div style="font-size:11px;font-weight:700;color:#5A6B7C;margin-bottom:4px">${escapeHtml(text.tags)}</div>
        <div>${buildTactileSessionTagsHtml(sessionInfo && sessionInfo.tags)}</div>
      </div>
    </div>`;
}

function buildTactileSessionCardShell(innerHtml) {
  const closeIconUrl = escapeHtml(AppPath.toApp("/assets/buttons/close.png"));
  return `
    <div class="tactile-session-card-header">
      ${innerHtml}
      <button class="tactile-session-card-close" type="button" data-close-tactile-session-card aria-label="close">
        <img src="${closeIconUrl}" alt="">
      </button>
    </div>`;
}

function buildTactileSessionCardHtml(sessionId, sessionInfo, {
  loading = false,
  error = "",
  ownerUserId = null,
  osmPublished = false,
  osmRecordId = "",
} = {}) {
  const text = getTactileSessionText();
  if (loading) {
    return buildTactileSessionCardShell(`
      <div class="tactile-session-card-avatar" aria-hidden="true"></div>
      <div class="tactile-session-card-meta">
        <div class="tactile-session-card-message">${escapeHtml(text.loading)}</div>
      </div>
    `);
  }

  if (error) {
    return buildTactileSessionCardShell(`
      <div class="tactile-session-card-avatar" aria-hidden="true"></div>
      <div class="tactile-session-card-meta">
        <span class="tactile-session-card-time">${escapeHtml(text.sessionId)}: ${escapeHtml(sessionId)}</span>
        <div class="tactile-session-card-message is-error">${escapeHtml(error)}</div>
      </div>
    `);
  }

  const username = escapeHtml(buildTactileSessionUsername(sessionInfo, ownerUserId));
  const createdAt = escapeHtml(formatTactileSessionDate(sessionInfo && sessionInfo.createdAt));
  const iconUrl = normalizeAppAssetUrl(sessionInfo && sessionInfo.iconUrl);
  const fallbackIconUrl = escapeHtml(AppPath.toApp("/assets/account_default.png"));
  const iconSrc = escapeHtml(iconUrl || AppPath.toApp("/assets/account_default.png"));
  const closeIconUrl = escapeHtml(AppPath.toApp("/assets/buttons/close.png"));
  const memoEditIconUrl = escapeHtml(AppPath.toApp("/assets/buttons/memo_edit.png"));
  const deleteIconUrl = escapeHtml(AppPath.toApp("/assets/buttons/delete.png"));
  const memoValue = sessionInfo && sessionInfo.memo != null ? String(sessionInfo.memo).trim() : "";
  const publicationLabel = osmPublished ? text.osmPublished
    : (sessionInfo?.isPublic === false || sessionInfo?.publicationLevel === 0) ? text.privateRecord : text.stepByOnly;
  const publicationBadge = `<div class="tactile-session-publication-status ${osmPublished ? "is-osm" : "is-stepby"}">${escapeHtml(publicationLabel)}</div>`;
  const canEditOwnSession = isOwnTactileSession(ownerUserId);
  const separateShare = window.APP_CONFIG?.ENVIRONMENT === "alpha" && isCurrentUserPro && canEditOwnSession && sessionInfo;
  const tagsHtml=buildTactileSessionTagsHtml(sessionInfo && sessionInfo.tags);
  const sharedReadOnly=window.APP_CONFIG?.ENVIRONMENT==="alpha"&&sessionInfo?.sharedFromUsername&&!separateShare;
  const memoInline=separateShare||sharedReadOnly;
  const memoEditButton = `<button class="tactile-session-card-edit-action" type="button" aria-label="${escapeHtml(text.memoEdit)}" title="${escapeHtml(text.memoEdit)}" data-edit-tactile-memo="${escapeHtml(sessionId)}">
        <img src="${memoEditIconUrl}" alt="">
        ${memoInline ? "" : `<span>${escapeHtml(text.memoEdit)}</span>`}
      </button>`;
  const memoHtml = memoValue || canEditOwnSession || sharedReadOnly
    ? `
    <div class="tactile-session-card-memo">
      <div class="tactile-session-card-memo-head">
        ${memoInline
          ? `<h2 class="tactile-session-card-memo-label"><span class="section-label-icon" aria-hidden="true"><img src="${escapeHtml(AppPath.toApp("/assets/displays/path_memo_green.png"))}" width="20" height="20" alt=""></span><span>${escapeHtml(text.memo)}</span></h2>`
          : `<div class="tactile-session-card-memo-label">${escapeHtml(text.memo)}</div>`}
        ${memoInline ? memoEditButton : ""}
      </div>
      <div class="tactile-session-card-memo-body${memoValue ? "" : " is-empty"}">${escapeHtml(memoValue || text.memoEmpty)}</div>
    </div>`
    : "";
  const actionButtons = canEditOwnSession
    ? `
    <div class="tactile-session-card-actions">
      ${separateShare ? "" : memoEditButton}
      <button class="tactile-session-card-delete" type="button" aria-label="${escapeHtml(osmPublished ? text.deleteOsm : text.deleteStepBy)}" ${osmPublished
        ? `data-revert-osm-record="${escapeHtml(osmRecordId || sessionId)}"`
        : `data-deactivate-tactile-session="${escapeHtml(sessionId)}"`}>
        <img src="${separateShare ? escapeHtml(AppPath.toApp("/assets/buttons/path_delete_white.png")) : deleteIconUrl}" alt="">
        ${separateShare ? "" : `<span>${escapeHtml(osmPublished ? text.deleteOsm : text.deleteStepBy)}</span>`}
      </button>
    </div>`
    : sharedReadOnly ? `<div class="tactile-session-card-actions" data-share-roster-session="${escapeHtml(sessionId)}"></div>` : "";

  return `
    ${sessionInfo?.sharedFromUsername && window.StepBySharingControls?.sharedFromText
      ? `<div class="alpha-shared-from" data-path-shared-from="${escapeHtml(sessionId)}"><span>${escapeHtml(window.StepBySharingControls.sharedFromText(sessionInfo.sharedFromUsername))}</span></div>` : ""}
    <div class="tactile-session-card-header">
      <img class="tactile-session-card-avatar" src="${iconSrc}" alt="${username}" onerror="this.onerror=null;this.src='${fallbackIconUrl}'">
      <div class="tactile-session-card-meta">
        <span class="tactile-session-card-username">${username}</span>
        <span class="tactile-session-card-time">${createdAt}</span>
        ${tagsHtml ? `<div class="tactile-session-card-tags">${tagsHtml}</div>` : ""}
      </div>
      <button class="tactile-session-card-close" type="button" data-close-tactile-session-card aria-label="close">
        <img src="${closeIconUrl}" alt="">
      </button>
    </div>
    ${separateShare
      ? `<section class="alpha-session-sharing" data-session-id="${escapeHtml(sessionId)}"
          data-can-publish="${!osmPublished && sessionInfo.canSetPublication === true}" data-public="${sessionInfo.isPublic === true}">
        ${!osmPublished && sessionInfo.canSetPublication ? "" : publicationBadge}
        </section>`
      : publicationBadge}
    ${memoHtml}
    ${actionButtons}`;
}

function ensureTactileSessionCard() {
  if (!mapRowEl) {
    return tactileSessionCardEl;
  }
  if (!tactileSessionBackdropEl) {
    tactileSessionBackdropEl = document.createElement("div");
    tactileSessionBackdropEl.className = "tactile-session-backdrop hidden";
    tactileSessionBackdropEl.addEventListener("click", () => {
      hideTactileSessionCard();
    });
    tactileSessionBackdropEl.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
    });
    mapRowEl.appendChild(tactileSessionBackdropEl);
  }
  if (tactileSessionCardEl) {
    return tactileSessionCardEl;
  }
  tactileSessionCardEl = document.createElement("section");
  tactileSessionCardEl.className = "tactile-session-card hidden";
  tactileSessionCardEl.setAttribute("aria-live", "polite");
  tactileSessionCardEl.addEventListener("click", (event) => {
    event.stopPropagation();
  });
  tactileSessionCardEl.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
  });
  mapRowEl.appendChild(tactileSessionCardEl);
  return tactileSessionCardEl;
}

function hideTactileSessionCard() {
  tactileSessionCardLatLng = null;
  if (activeTactileSessionPolyline && typeof activeTactileSessionPolyline.setStyle === "function") {
    activeTactileSessionPolyline.setStyle({
      color: activeTactileSessionPolyline.options.stepByBaseColor || "#00b050",
      fillColor: activeTactileSessionPolyline.options.stepByBaseColor || "#00b050",
      fillOpacity: activeTactileSessionPolyline.options.stepByBaseOpacity ?? 0.85,
      radius: 2,
      weight: 4,
      opacity: activeTactileSessionPolyline.options.stepByBaseOpacity ?? 0.85,
    });
  }
  activeTactileSessionPolyline = null;
  if (tactileSessionBackdropEl) {
    tactileSessionBackdropEl.classList.add("hidden");
  }
  if (!tactileSessionCardEl) {
    return;
  }
  tactileSessionCardEl.classList.add("hidden");
}

function setActiveTactileSessionPolyline(polyline) {
  if (activeTactileSessionPolyline === polyline) {
    if (polyline && typeof polyline.bringToFront === "function") {
      polyline.bringToFront();
    }
    return;
  }

  if (activeTactileSessionPolyline && typeof activeTactileSessionPolyline.setStyle === "function") {
    activeTactileSessionPolyline.setStyle({
      color: activeTactileSessionPolyline.options.stepByBaseColor || "#00b050",
      fillColor: activeTactileSessionPolyline.options.stepByBaseColor || "#00b050",
      fillOpacity: activeTactileSessionPolyline.options.stepByBaseOpacity ?? 0.85,
      radius: 2,
      weight: 4,
      opacity: activeTactileSessionPolyline.options.stepByBaseOpacity ?? 0.85,
    });
  }

  activeTactileSessionPolyline = polyline || null;
  if (activeTactileSessionPolyline && typeof activeTactileSessionPolyline.setStyle === "function") {
    activeTactileSessionPolyline.setStyle({
      color: "#ff7a00",
      fillColor: "#ff7a00",
      fillOpacity: 1,
      radius: 4,
      weight: 8,
      opacity: 1,
    });
    if (typeof activeTactileSessionPolyline.bringToFront === "function") {
      activeTactileSessionPolyline.bringToFront();
    }
  }
}

function positionTactileSessionCard(latlng) {
  if (!tactileSessionCardEl || tactileSessionCardEl.classList.contains("hidden") || !mapRowEl) {
    return;
  }
  const rowRect = mapRowEl.getBoundingClientRect();
  const cardRect = tactileSessionCardEl.getBoundingClientRect();
  const horizontalInset = 22;
  const bottomInset = 20;
  const cardWidth = Math.min(cardRect.width || rowRect.width - horizontalInset * 2, rowRect.width - horizontalInset * 2);
  const left = Math.max(horizontalInset, (rowRect.width - cardWidth) / 2);
  const top = Math.max(12, rowRect.height - (cardRect.height || 0) - bottomInset);

  tactileSessionCardEl.style.left = `${Math.round(left)}px`;
  tactileSessionCardEl.style.top = `${Math.round(top)}px`;
}

function renderTactileSessionCard(contentHtml, latlng) {
  const card = ensureTactileSessionCard();
  if (!card) {
    return;
  }
  tactileSessionCardLatLng = latlng || null;
  card.innerHTML = contentHtml;
  const sharingHost = card.querySelector(".alpha-session-sharing");
  card.classList.toggle("has-alpha-session-sharing",Boolean(sharingHost));
  if (sharingHost) window.StepByMountAlphaSessionSharing?.(sharingHost, card.querySelector(".tactile-session-card-actions"));
  const sharedFrom=card.querySelector("[data-path-shared-from]");
  card.classList.toggle("has-shared-path",Boolean(sharedFrom));
  if(sharedFrom)window.StepByMountPathSenderBlock?.(sharedFrom);
  const rosterHost=card.querySelector("[data-share-roster-session]");
  if(rosterHost&&window.StepBySharingControls){
    const controls=window.StepBySharingControls;
    rosterHost.append(controls.shareButton(()=>controls.openShareRoster(async()=>{
      const params=new URLSearchParams({sessionId:rosterHost.dataset.shareRosterSession});
      const response=await authFetch("/api/alpha-sharing/session-recipients?"+params,{cache:"no-store"});
      if(!response.ok)throw Error();
      return response.json();
    })));
  }
  if (tactileSessionBackdropEl) {
    tactileSessionBackdropEl.classList.remove("hidden");
  }
  card.classList.remove("hidden");
  const closeBtn = card.querySelector("[data-close-tactile-session-card]");
  if (closeBtn) {
    closeBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      hideTactileSessionCard();
    });
  }
  const deleteBtn = card.querySelector("[data-deactivate-tactile-session]");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      const targetSessionId = target instanceof HTMLElement
        ? String(target.getAttribute("data-deactivate-tactile-session") || "").trim()
        : "";
      if (!targetSessionId) {
        return;
      }
      void deactivateTactileSession(targetSessionId, target);
    });
  }
  const osmRevertBtn = card.querySelector("[data-revert-osm-record]");
  if (osmRevertBtn) {
    osmRevertBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      const recordId = target instanceof HTMLElement
        ? String(target.getAttribute("data-revert-osm-record") || "").trim()
        : "";
      if (!recordId) return;
      void requestOwnedOsmRevert(recordId, target);
    });
  }
  const memoEditBtn = card.querySelector("[data-edit-tactile-memo]");
  if (memoEditBtn) {
    memoEditBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      const targetSessionId = target instanceof HTMLElement
        ? String(target.getAttribute("data-edit-tactile-memo") || "").trim()
        : "";
      if (!targetSessionId) {
        return;
      }
      void editTactileSessionMemo(targetSessionId, target);
    });
  }
  positionTactileSessionCard(tactileSessionCardLatLng);
}

async function editTactileSessionMemo(sessionId, buttonEl) {
  if (!sessionId) {
    return;
  }
  const text = getTactileSessionText();
  const cached = tactileSessionInfoCache.get(sessionId);
  const sessionInfo = cached && !(cached instanceof Promise) ? cached : null;
  const currentMemo = sessionInfo && sessionInfo.memo != null ? String(sessionInfo.memo) : "";
  const nextMemo = window.prompt(text.memoPrompt, currentMemo);
  if (nextMemo == null || nextMemo === currentMemo) {
    return;
  }

  if (buttonEl instanceof HTMLButtonElement) {
    buttonEl.disabled = true;
  }

  try {
    const res = await authFetch("/api/session/memo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        memo: nextMemo,
      }),
    });
    if (!res.ok) {
      throw new Error(`session memo failed: ${res.status}`);
    }
    if (sessionInfo) {
      const updatedSessionInfo = { ...sessionInfo, memo: nextMemo };
      tactileSessionInfoCache.set(sessionId, updatedSessionInfo);
    } else {
      tactileSessionInfoCache.delete(sessionId);
    }
    const body=buttonEl?.closest(".tactile-session-card")?.querySelector(".tactile-session-card-memo-body");
    if(body&&buttonEl.isConnected){
      body.textContent=nextMemo.trim()||text.memoEmpty;
      body.classList.toggle("is-empty",!nextMemo.trim());
      positionTactileSessionCard(tactileSessionCardLatLng);
    }
  } catch (err) {
    console.error("[editTactileSessionMemo] Error:", err);
    window.alert(text.memoSaveFailed);
  } finally {
    if (buttonEl instanceof HTMLButtonElement) {
      buttonEl.disabled = false;
    }
  }
}

async function deactivateTactileSession(sessionId, buttonEl) {
  if (!sessionId) {
    return;
  }
  const text = getTactileSessionText();
  if (!window.confirm(text.deleteConfirm)) {
    return;
  }

  if (buttonEl instanceof HTMLButtonElement) {
    buttonEl.disabled = true;
  }

  try {
    const res = await authFetch("/api/session/deactivate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    if (!res.ok) {
      throw new Error(`session deactivate failed: ${res.status}`);
    }
    tactileSessionInfoCache.delete(sessionId);
    hideTactileSessionCard();
    loadAndShowAllRecords();
  } catch (err) {
    console.error("[deactivateTactileSession] Error:", err);
    if (buttonEl instanceof HTMLButtonElement) {
      buttonEl.disabled = false;
    }
    window.alert(text.deleteFailed);
  }
}

function fetchTactileSessionInfo(sessionId) {
  if (!sessionId) {
    return Promise.reject(new Error("missing_session_id"));
  }
  if (tactileSessionInfoCache.has(sessionId)) {
    const cached = tactileSessionInfoCache.get(sessionId);
    return cached instanceof Promise ? cached : Promise.resolve(cached);
  }

  const params = new URLSearchParams({ sessionId });
  const request = authFetch(`/api/tactile-session-info?${params.toString()}`, { cache: "no-store" })
    .then((res) => {
      if (!res.ok) {
        throw new Error(`tactile-session-info fetch failed: ${res.status}`);
      }
      return res.json();
    })
    .then((payload) => {
      const session = payload && payload.success ? payload.session : null;
      if (!session) {
        throw new Error("session_not_found");
      }
      tactileSessionInfoCache.set(sessionId, session);
      return session;
    })
    .catch((err) => {
      tactileSessionInfoCache.delete(sessionId);
      throw err;
    });

  tactileSessionInfoCache.set(sessionId, request);
  return request;
}

function isNonProVisibleTactileSession(path) {
  if (isCurrentUserPro) {
    return true;
  }
  const publicCodes = new Set(["tactile_paving", "tactile_paving_jis", "tactile_paving_non_jis"]);
  if (Array.isArray(path && path.tag_codes)) {
    return path.tag_codes.some((code) => publicCodes.has(String(code).trim()));
  }
  // Older cached responses have labels only. Never infer visibility from private tags.
  const publicLabels = new Set(["点字ブロック", "JISの点字ブロック", "JISではない点字ブロック"]);
  return (Array.isArray(path && path.tags) ? path.tags : []).some((tag) => publicLabels.has(String(tag).trim()));
}

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

const redPinIcon = L.icon({
  iconUrl: window.APP_CONFIG?.ENVIRONMENT === "alpha"
    ? AppPath.toApp("/assets/current-location-pin.svg")
    : "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});
const bluePinIcon = L.divIcon({
  className: "road-info-pin-icon",
  html: '<span class="road-info-pin-shape" aria-hidden="true"></span>',
  iconSize: [30, 36],
  iconAnchor: [15, 34],
});

let MIN_REQUEST_INTERVAL_MS = 2000; // 2秒間隔
let latestLocation = null; // OSからの最新位置情報を保持する変数
let marker = null;
const trail = [];
const MAX_TRAIL = 100;
let lastSent = null;
let lastRequestTime = 0;
let latestSnappedAt = 0;
let latestGpsFixSequence = 0;
let lastLiveGpsReceivedAt = 0;
let lastGpsWatchRestartAt = 0;
let browserMatchInFlight = false;
let queuedBrowserMatch = null;
let browserMatchDrainPromise = Promise.resolve();
// MacのChrome/SafariはいずれもmacOSの位置情報基盤を使い、Androidより
// 更新間隔が長くマッチ結果が遅れて返ることがある。iPadはここに含めない。
const IS_MAC_DESKTOP_BROWSER = /Macintosh|Mac OS X/i.test(navigator.userAgent || "") &&
  Number(navigator.maxTouchPoints || 0) === 0;
const GPS_WATCHDOG_INTERVAL_MS = 10000;
const GPS_WATCH_STALE_MS = 30000;
const GPS_WATCH_RESTART_COOLDOWN_MS = 15000;
const FITTED_MARKER_STALE_MS = 10000;
let recordEnabled = false;
let recordPaused = false;
// post_road 等の他画面で録音が継続されていた場合に備え、localStorage から状態を復元する。
// 期限は1時間とし、それより古いものは破棄する（誤動作・取り残し対策）。
(function restoreRecordingStateFromStorage() {
  try {
    const raw = localStorage.getItem("recordingState.v1");
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.recordEnabled || !parsed.currentSessionId) return;
    if (Number.isFinite(parsed.savedAt) && Date.now() - parsed.savedAt > 60 * 60 * 1000) {
      localStorage.removeItem("recordingState.v1");
      return;
    }
    recordEnabled = true;
    recordPaused = Boolean(parsed.recordPaused);
    // currentSessionId は後で宣言される変数なので、グローバルに直接代入する。
    window.__restoredRecordingSessionId = parsed.currentSessionId;
    window.__restoredRecordingRawPoints = Array.isArray(parsed.rawPoints)
      ? parsed.rawPoints.slice(-5000) : [];
    window.__restoredRecordingSessionIds = Array.isArray(parsed.sessionIds)
      ? parsed.sessionIds.filter(Boolean) : [parsed.currentSessionId];
    window.__restoredCurrentSessionRawStartIndex = Number.isInteger(parsed.currentSessionRawStartIndex)
      ? parsed.currentSessionRawStartIndex : 0;
  } catch (e) {}
})();
let recordedRawPoints = []; // 記録開始から終了までのrawデータ（全セッション合算）
let recordedSnappedPoints = []; // 記録開始から終了までのsnappedデータ（全セッション合算）
let currentSessionRawPoints = []; // 現在セッションのrawデータ
let currentSessionSnappedPoints = []; // 現在セッションのsnappedデータ
let currentSessionRawStartIndex = 0;
let currentSessionSnappedStartIndex = 0;
let recordingSessionIds = []; // 記録開始から終了までに作成したセッションID一覧
let tracePolyline = null; // trace_attributesの結果を表示する黄緑線
let currentSessionId = null;
if (typeof window !== "undefined" && window.__restoredRecordingSessionId) {
  currentSessionId = window.__restoredRecordingSessionId;
  const restoredRawPoints = Array.isArray(window.__restoredRecordingRawPoints)
    ? window.__restoredRecordingRawPoints.filter((point) => point && Number.isFinite(Number(point.lat)) && Number.isFinite(Number(point.lng)))
      .map((point) => ({ lat: Number(point.lat), lng: Number(point.lng), accuracy: Number.isFinite(Number(point.accuracy)) ? Number(point.accuracy) : null }))
    : [];
  recordedRawPoints = restoredRawPoints.slice();
  currentSessionRawStartIndex = Math.max(0, Math.min(
    Number(window.__restoredCurrentSessionRawStartIndex) || 0,
    restoredRawPoints.length
  ));
  currentSessionRawPoints = restoredRawPoints.slice(currentSessionRawStartIndex);
  recordingSessionIds = Array.isArray(window.__restoredRecordingSessionIds)
    ? [...new Set(window.__restoredRecordingSessionIds.filter(Boolean))]
    : [currentSessionId];
  delete window.__restoredRecordingSessionId;
  delete window.__restoredRecordingRawPoints;
  delete window.__restoredRecordingSessionIds;
  delete window.__restoredCurrentSessionRawStartIndex;
}
let currentSessionStartedAt = null;
let traceConfirmMap = null;
let traceConfirmPathLayer = null;
let isHandlingRecordToggle = false;
let isHandlingPauseToggle = false;
let currentUserId = null;
let latestSnappedLocation = null;
let hasLiveGpsFix = false;
let hasLiveMatchedFix = false;
let mapLayoutSyncTimer = null;
let gpsBlinkTimer = null;
const GPS_BLINK_DURATION_MS = 80;
// 記録停止後は保存確認を優先する。道路網の新規取得が遅い場合も、
// 生座標を安全に保存して管理者画面で後から再マップマッチングできる。
const TRACE_PREVIEW_WAIT_MS = IS_MAC_DESKTOP_BROWSER ? 5000 : 1500;
let lastGpsUpdateStamp = "";
let isCurrentUserPro = false;
let alphaPrivateMapEnabled = false;
let alphaMapTapPopup = null;
const alphaRouteOverlay = window.StepByAlphaRouteOverlay?.create({
  map, fetcher:authFetch, getUserId:()=>currentUserId, isPro:()=>isCurrentUserPro,
  shouldIgnoreTap:shouldIgnoreMapTap,openTap:openAlphaMapTap,
  onClear:()=>{
    if(alphaMapTapPopup)map.closePopup(alphaMapTapPopup);
    alphaMapTapPopup=null;
  },
});

window.addEventListener("pageshow",event=>{
  if(event.persisted)void alphaRouteOverlay?.refresh();
});
if(alphaRouteOverlay)document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible")void alphaRouteOverlay.refresh();
});
window.addEventListener("storage",event=>{
  if(event.key===null||event.key===window.StepByRouteDisplay?.storageKey?.(currentUserId)){
    void alphaRouteOverlay?.refresh();
  }
});

function alphaMapVisibility() {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return null;
  // 起動直後はPRO状態が未取得。条件を省略すると本人の非公開・共有情報も返るため、
  // 明示的にONにするまでは公開限定で取得する。
  return isCurrentUserPro && alphaPrivateMapEnabled ? "with-private" : "public";
}

function updateAlphaPrivateMapControl() {
  const mount = document.querySelector(".map-controls-content");
  if (!mount) return;
  let row = document.getElementById("alpha-private-map-filter");
  if (!isCurrentUserPro) {
    alphaPrivateMapEnabled = false;
    row?.remove();
    return;
  }
  if (row) return;
  const english = document.documentElement.lang !== "ja";
  row = document.createElement("div");
  row.id = "alpha-private-map-filter";
  const caption = document.createElement("span");
  caption.id = "alpha-private-map-filter-label";
  caption.textContent = english ? "Show private map information" : "非公開にしている地図情報を表示";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-labelledby", caption.id);
  const state = document.createElement("span");
  state.className = "alpha-map-switch-group";
  const off = document.createElement("span");
  const on = document.createElement("span");
  off.textContent = "OFF";
  on.textContent = "ON";
  off.setAttribute("aria-hidden", "true");
  on.setAttribute("aria-hidden", "true");
  const updateSwitch = () => {
    toggle.setAttribute("aria-checked", String(alphaPrivateMapEnabled));
  };
  updateSwitch();
  toggle.onclick = () => {
    alphaPrivateMapEnabled = !alphaPrivateMapEnabled;
    updateSwitch();
    if (!alphaPrivateMapEnabled) {
      // OFFでは非公開の描画を即時に消す。ONなら公開表示を取得完了まで維持。
      clearAllRecordsFromMap();
      clearRoadInfoPointsFromMap();
      hideTactileSessionCard();
    }
    applyMapInfoVisibility();
    saveMapReturnCache();
  };
  state.append(off,toggle,on);
  row.append(caption,state);
  mount.prepend(row);
}
let traceTagOptions = [];
const selectedTraceTagIds = new Set();

// Valhallaの6桁精度ポリラインをデコードする関数
function decodePolyline(str, precision) {
  let index = 0,
    lat = 0,
    lng = 0,
    coordinates = [],
    shift = 0,
    result = 0,
    byte = null,
    latitude_change,
    longitude_change,
    factor = Math.pow(10, precision || 6);

  while (index < str.length) {
    byte = null;
    shift = 0;
    result = 0;

    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    latitude_change = ((result & 1) ? ~(result >> 1) : (result >> 1));

    shift = 0;
    result = 0;

    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    longitude_change = ((result & 1) ? ~(result >> 1) : (result >> 1));

    lat += latitude_change;
    lng += longitude_change;

    coordinates.push([lat / factor, lng / factor]);
  }

  return coordinates;
}

let allRecordsMarkers = [];
let osmTactileMarkers = [];
// 復帰直後はマップ表示位置の自動中央追従を抑止するフラグ。
// applyCachedLocation または restoreMapReturnCache で mapReturnCache の位置を復元した直後に true にし、
// ユーザーが地図に触れる（ドラッグ／ズーム）まで auto-center を抑止する。
let suppressAutoCenterAfterReturn = false;
let roadInfoMarkers = [];
let cachedVisibleSessionPaths = [];
let cachedOsmFeatures = [];
const OSM_TILE_USER_METADATA_TTL_MS = 30 * 60 * 1000;
const osmTileUserMetadata = window.StepByOsmTileCache
  ? new window.StepByOsmTileCache.UserMetadataCache(OSM_TILE_USER_METADATA_TTL_MS)
  : null;
let cachedVisibleRoadInfoPoints = [];
const tactileSessionInfoCache = new Map();
let tactileSessionBackdropEl = null;
let tactileSessionCardEl = null;
let tactileSessionCardLatLng = null;
let activeTactileSessionPolyline = null;
let isZooming = false;
let suppressMapTapUntil = 0;
let osmTactileLoadRequestSeq = 0;
let recordsLoadRequestSeq = 0;
let roadInfoLoadRequestSeq = 0;
let roadInfoViewportRefreshTimer = null;
const MAP_TAP_SUPPRESS_AFTER_ZOOM_MS = 400;
const MAP_DISPLAY_SETTINGS_KEY = "mapDisplaySettings.v1";
const MAP_CONTROLS_COLLAPSED_KEY = "mapControlsCollapsed.v1";
const MAP_INFO_VISIBILITY_KEY = "mapInfoVisibility.v1";
const CENTER_CURRENT_KEY = "centerCurrentEnabled.v1";
const LAST_LOCATION_CACHE_KEY = "lastKnownLocation.v1";
const MAP_RETURN_CACHE_KEY = "mapReturnCache.v1";
const ALPHA_MAP_RETURN_STATE_KEY = "stepby.alpha.mapReturnState.v1";
const MAP_RETURN_CACHE_MAX_AGE_MS = 5 * 60 * 1000;
// 地図表示のトグル状態はローカル保存して再訪時に復元する。
const DEFAULT_MAP_DISPLAY_SETTINGS = {
  showAppTactile: true,
  showOsmTactile: true,
  showAllRoadInfo: true,
  showOnlyMyTactile: false,
  showOnlyMyRoadInfo: false,
};

function loadMapDisplaySettings() {
  try {
    const raw = localStorage.getItem(MAP_DISPLAY_SETTINGS_KEY);
    if (!raw) {
      return { ...DEFAULT_MAP_DISPLAY_SETTINGS };
    }
    const parsed = JSON.parse(raw);
    return {
      showAppTactile: typeof parsed?.showAppTactile === "boolean" ? parsed.showAppTactile : DEFAULT_MAP_DISPLAY_SETTINGS.showAppTactile,
      showOsmTactile: typeof parsed?.showOsmTactile === "boolean" ? parsed.showOsmTactile : DEFAULT_MAP_DISPLAY_SETTINGS.showOsmTactile,
      showAllRoadInfo: typeof parsed?.showAllRoadInfo === "boolean" ? parsed.showAllRoadInfo : DEFAULT_MAP_DISPLAY_SETTINGS.showAllRoadInfo,
      showOnlyMyTactile: typeof parsed?.showOnlyMyTactile === "boolean" ? parsed.showOnlyMyTactile : DEFAULT_MAP_DISPLAY_SETTINGS.showOnlyMyTactile,
      showOnlyMyRoadInfo: typeof parsed?.showOnlyMyRoadInfo === "boolean" ? parsed.showOnlyMyRoadInfo : DEFAULT_MAP_DISPLAY_SETTINGS.showOnlyMyRoadInfo,
    };
  } catch (err) {
    console.warn("[Settings] Failed to parse map display settings. Use defaults.", err);
    return { ...DEFAULT_MAP_DISPLAY_SETTINGS };
  }
}

const mapDisplaySettings = loadMapDisplaySettings();

function refreshMapDisplaySettings() {
  const latest = loadMapDisplaySettings();
  mapDisplaySettings.showAppTactile = Boolean(latest.showAppTactile);
  mapDisplaySettings.showOsmTactile = Boolean(latest.showOsmTactile);
  mapDisplaySettings.showAllRoadInfo = Boolean(latest.showAllRoadInfo);
  mapDisplaySettings.showOnlyMyTactile = Boolean(latest.showOnlyMyTactile);
  mapDisplaySettings.showOnlyMyRoadInfo = Boolean(latest.showOnlyMyRoadInfo);
}

function loadMapControlsCollapsed() {
  try {
    return localStorage.getItem(MAP_CONTROLS_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function saveMapControlsCollapsed(collapsed) {
  try {
    localStorage.setItem(MAP_CONTROLS_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // ignore storage failure
  }
}

function loadMapInfoVisibility() {
  try {
    const raw = localStorage.getItem(MAP_INFO_VISIBILITY_KEY);
    if (raw === "1") {
      return true;
    }
    if (raw === "0") {
      return false;
    }
  } catch {
    // ignore storage failure
  }
  return false;
}

function saveMapInfoVisibility(visible) {
  try {
    localStorage.setItem(MAP_INFO_VISIBILITY_KEY, visible ? "1" : "0");
  } catch {
    // ignore storage failure
  }
}

function loadCenterCurrentEnabled() {
  try {
    const raw = localStorage.getItem(CENTER_CURRENT_KEY);
    if (raw === "1") {
      return true;
    }
    if (raw === "0") {
      return false;
    }
  } catch {
    // ignore storage failure
  }
  return true;
}

function saveCenterCurrentEnabled(enabled) {
  try {
    localStorage.setItem(CENTER_CURRENT_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage failure
  }
}

function cloneSerializable(value) {
  if (value == null) {
    return value;
  }
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
}

function getVisibleTactilePaths(paths) {
  if (!Array.isArray(paths)) {
    return [];
  }
  return paths.filter((path) => {
    // αのAPIは閲覧権限を確認済み。共有先でも地図上で元記録を表示する。
    if (globalThis.APP_CONFIG?.ENVIRONMENT === "alpha" && path?.is_shared === true) return true;
    // Older map-return caches may still contain private geometry from another user.
    if (path && path.record_class === "pro_private") {
      const ownerUserId = Number(path.user_id);
      if (!Number.isFinite(ownerUserId) || !Number.isFinite(Number(currentUserId)) ||
          Number(currentUserId) <= 0 || ownerUserId !== Number(currentUserId)) return false;
    }
    if (!isNonProVisibleTactileSession(path)) {
      return false;
    }
    if (!shouldShowOnlyMyTactile()) {
      return true;
    }
    const ownerUserId = Number(path && path.user_id);
    return Number.isFinite(ownerUserId) && Number.isFinite(currentUserId) && ownerUserId === currentUserId;
  });
}

function getVisibleRoadInfoPoints(points) {
  if (!Array.isArray(points)) {
    return [];
  }
  return points.filter((point) => {
    if (String(point && point.status || "").toLowerCase() === "inactive") {
      return false;
    }
    if (globalThis.APP_CONFIG?.ENVIRONMENT === "alpha") return true; // APIの個別共有・絞り込みを優先
    if (!shouldShowOnlyMyRoadInfo()) {
      return true;
    }
    const createdBy = Number(point && point.createdBy);
    return Number.isFinite(createdBy) && Number.isFinite(currentUserId) && createdBy === currentUserId;
  });
}

function buildMapReturnCachePayload() {
  const center = typeof map?.getCenter === "function" ? map.getCenter() : null;
  const zoom = typeof map?.getZoom === "function" ? map.getZoom() : NaN;
  const payload = {
    savedAt: Date.now(),
    mapInfoEnabled: isMapInfoEnabled(),
    centerCurrentEnabled: isCenterCurrentEnabled(),
    mapDisplaySettings: { ...mapDisplaySettings },
    center: center && Number.isFinite(center.lat) && Number.isFinite(center.lng)
      ? { lat: center.lat, lng: center.lng }
      : null,
    zoom: Number.isFinite(zoom) ? zoom : null,
    visibleSessionPaths: cloneSerializable(cachedVisibleSessionPaths) || [],
    visibleRoadInfoPoints: cloneSerializable(cachedVisibleRoadInfoPoints) || [],
  };
  return payload;
}

function saveMapReturnCache() {
  // αでは非公開化・共有解除後に、古い権限の地物を再描画しない。
  if (window.APP_CONFIG?.ENVIRONMENT === "alpha") {
    if (!Number.isSafeInteger(currentUserId) || currentUserId <= 0) return;
    try {
      const center = map.getCenter(), zoom = map.getZoom();
      sessionStorage.setItem(`${ALPHA_MAP_RETURN_STATE_KEY}.${currentUserId}`, JSON.stringify({
        center: {lat:center.lat,lng:center.lng}, zoom, privateEnabled:alphaPrivateMapEnabled,
      }));
    } catch {}
    return;
  }
  try {
    sessionStorage.setItem(MAP_RETURN_CACHE_KEY, JSON.stringify(buildMapReturnCachePayload()));
  } catch {
    // ignore storage failure
  }
}

function loadMapReturnCache() {
  if (window.APP_CONFIG?.ENVIRONMENT === "alpha") return null;
  try {
    const raw = sessionStorage.getItem(MAP_RETURN_CACHE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    const savedAt = Number(parsed && parsed.savedAt);
    if (!Number.isFinite(savedAt) || (Date.now() - savedAt) > MAP_RETURN_CACHE_MAX_AGE_MS) {
      sessionStorage.removeItem(MAP_RETURN_CACHE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function applyPersistedHomeToggleState() {
  if (toggleShowMapInfoBtn) {
    toggleShowMapInfoBtn.checked = loadMapInfoVisibility();
  }
  if (toggleCenterCurrentBtn) {
    toggleCenterCurrentBtn.checked = loadCenterCurrentEnabled();
  }
}

function restoreMapReturnCache() {
  const cached = loadMapReturnCache();
  if (!cached) {
    return false;
  }

  // 地図位置とズームは地図情報表示の状態に関わらず常に復元し、
  // 他画面から戻ったときに表示位置がリセットされないようにする。
  if (!isCenterCurrentEnabled() && cached.center && Number.isFinite(cached.center.lat) && Number.isFinite(cached.center.lng)) {
    const nextZoom = Number.isFinite(Number(cached.zoom)) ? Number(cached.zoom) : map.getZoom();
    map.setView([cached.center.lat, cached.center.lng], nextZoom, { animate: false });
    osmTileViewportReady = true;
    suppressAutoCenterAfterReturn = true;
  }

  // 取得済みデータの復元は、地図情報表示ONで保存されていたときのみ行う。
  if (cached.mapInfoEnabled) {
    cachedVisibleSessionPaths = Array.isArray(cached.visibleSessionPaths)
      ? cloneSerializable(cached.visibleSessionPaths) || []
      : [];
    // 表示専用OSM点字ブロックはブラウザストレージへ保存せず、画面ごとに読み直す。
    cachedOsmFeatures = [];
    cachedVisibleRoadInfoPoints = Array.isArray(cached.visibleRoadInfoPoints)
      ? cloneSerializable(cached.visibleRoadInfoPoints) || []
      : [];

    if (shouldShowAppTactile() && cachedVisibleSessionPaths.length > 0) {
      showAllSessionPathsOnMap(cachedVisibleSessionPaths, { preFiltered: true });
    }
    if (shouldShowRoadInfo() && cachedVisibleRoadInfoPoints.length > 0) {
      showRoadInfoPointsOnMap(cachedVisibleRoadInfoPoints, { preFiltered: true });
    }
  }

  return true;
}

// αはアカウント単位の画面状態だけを復元する。地物は必ずAPIから取得し直す。
function restoreAlphaMapReturnState() {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha" || !Number.isSafeInteger(currentUserId) || currentUserId <= 0) return;
  try {
    const cached = JSON.parse(sessionStorage.getItem(`${ALPHA_MAP_RETURN_STATE_KEY}.${currentUserId}`) || "null");
    if (!cached) return;
    alphaPrivateMapEnabled = cached.privateEnabled === true;
    if (!Number.isFinite(cached.zoom) || !Number.isFinite(cached.center?.lat) || !Number.isFinite(cached.center?.lng)) return;
    const center = isCenterCurrentEnabled() ? map.getCenter() : cached.center;
    map.setView([center.lat,center.lng],cached.zoom,{animate:false});
    if (!isCenterCurrentEnabled()) {
      osmTileViewportReady = true;
      suppressAutoCenterAfterReturn = true;
    }
  } catch {}
}

function saveLastKnownLocation(lat, lng) {
  try {
    localStorage.setItem(
      LAST_LOCATION_CACHE_KEY,
      JSON.stringify({
        lat,
        lng,
        savedAt: Date.now(),
      })
    );
  } catch {
    // ignore storage failure
  }
}

function loadLastKnownLocation() {
  try {
    const raw = localStorage.getItem(LAST_LOCATION_CACHE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    const lat = Number(parsed && parsed.lat);
    const lng = Number(parsed && parsed.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }
    return { lat, lng };
  } catch {
    return null;
  }
}

function applyCachedLocation(cached) {
  if (!cached || !Number.isFinite(cached.lat) || !Number.isFinite(cached.lng)) {
    return false;
  }
  latestLocation = { lat: cached.lat, lng: cached.lng };
  // 保存された生GPSをマッチ済み現在地と偽って描画しない。
  latestSnappedLocation = null;
  updateTimestamp();
  if (coordsEl) {
    coordsEl.textContent = `Lat: ${cached.lat.toFixed(6)}, Lng: ${cached.lng.toFixed(6)}`;
  }
  if (rawCoordsEl) {
    rawCoordsEl.textContent = `Raw: ${cached.lat.toFixed(6)}, ${cached.lng.toFixed(6)}`;
  }
  if (isCenterCurrentEnabled()) {
    // 追従ONでは保存済みの地図中心より現在地を必ず優先する。
    suppressAutoCenterAfterReturn = false;
    const currentZoom = map.getZoom();
    map.setView([cached.lat, cached.lng], currentZoom, { animate: false });
    osmTileViewportReady = true;
  }
  return true;
}

function updateCurrentLocationMarker(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  if (!marker) {
    marker = L.marker([lat, lng], { icon: redPinIcon }).addTo(map);
  } else {
    marker.setLatLng([lat, lng]);
  }
}

function setMapControlsCollapsed(collapsed) {
  if (!mapLayoutEl || !mapControlsPanelEl || !mapControlsHandleEl) {
    return;
  }
  mapControlsPanelEl.classList.toggle("collapsed", collapsed);
  mapLayoutEl.classList.toggle("panel-collapsed", collapsed);
  mapControlsHandleEl.setAttribute("aria-expanded", collapsed ? "false" : "true");
  if (mapControlsHandleIconEl) {
    mapControlsHandleIconEl.src = collapsed
      ? "../assets/displays/up_66gray.png"
      : "../assets/displays/down_66gray.png";
  }
  if (mapControlsHandleLabelEl) {
    const lang = getCurrentLanguage();
    if (lang === "en") {
      mapControlsHandleLabelEl.textContent = collapsed ? "Open menu" : "Close menu";
    } else if (lang === "hi") {
      mapControlsHandleLabelEl.textContent = collapsed ? "मेनू खोलें" : "मेनू बंद करें";
    } else {
      mapControlsHandleLabelEl.textContent = collapsed ? "メニューを開く" : "メニューを閉じる";
    }
  }
  saveMapControlsCollapsed(collapsed);
  requestAnimationFrame(() => {
    map.invalidateSize();
    recenterToLatestLocation();
  });
  if (mapLayoutSyncTimer) {
    clearTimeout(mapLayoutSyncTimer);
  }
  mapLayoutSyncTimer = setTimeout(() => {
    map.invalidateSize();
    recenterToLatestLocation();
  }, 280);
}

function initMapControlsPanelGesture() {
  if (!mapControlsPanelEl || !mapControlsHandleEl) {
    return;
  }

  mapControlsHandleEl.addEventListener("click", () => {
    const collapsed = mapControlsPanelEl.classList.contains("collapsed");
    setMapControlsCollapsed(!collapsed);
  });

  mapControlsPanelEl.addEventListener("transitionend", (event) => {
    if (event.propertyName !== "grid-template-rows") {
      return;
    }
    map.invalidateSize();
    recenterToLatestLocation();
  });

  setMapControlsCollapsed(loadMapControlsCollapsed());
}

function isMapInfoEnabled() {
  return Boolean(toggleShowMapInfoBtn && toggleShowMapInfoBtn.checked);
}

function shouldShowAppTactile() {
  return isMapInfoEnabled() && (mapDisplaySettings.showAppTactile || mapDisplaySettings.showOnlyMyTactile);
}

function shouldShowOsmTactile() {
  return isMapInfoEnabled() && mapDisplaySettings.showOsmTactile;
}

function shouldShowRoadInfo() {
  return isMapInfoEnabled() && (mapDisplaySettings.showAllRoadInfo || mapDisplaySettings.showOnlyMyRoadInfo);
}

function shouldShowOnlyMyTactile() {
  // 「全体表示」がONのときは「自分のみ」は無効化して常に全件表示する。
  return Boolean(mapDisplaySettings.showOnlyMyTactile) && !Boolean(mapDisplaySettings.showAppTactile);
}

function shouldShowOnlyMyRoadInfo() {
  // 「全ての地点情報」がONのときは「自分のみ」は無効化して常に全件表示する。
  return Boolean(mapDisplaySettings.showOnlyMyRoadInfo) && !Boolean(mapDisplaySettings.showAllRoadInfo);
}

function shouldIgnoreMapTap(event) {
  if (isZooming || Date.now() < suppressMapTapUntil) {
    return true;
  }

  const originalEvent = event?.originalEvent;
  if (!originalEvent) {
    return false;
  }

  // Double click zoom/wheel zoom should not trigger navigation.
  return originalEvent.type === "dblclick" || originalEvent.type === "wheel" || originalEvent.type === "mousewheel";
}

function measureVisibleViewportHeight() {
  if (window.visualViewport && Number.isFinite(window.visualViewport.height) && window.visualViewport.height > 0) {
    return Number(window.visualViewport.height);
  }
  const fallback = Number(window.innerHeight);
  if (!Number.isFinite(fallback) || fallback <= 0) {
    return 0;
  }
  return fallback;
}

function measureAppBarSpacerHeight() {
  if (appBarSpacerEl) {
    const rect = appBarSpacerEl.getBoundingClientRect();
    if (Number.isFinite(rect.height) && rect.height > 0) {
      return rect.height;
    }
  }
  return 56;
}

function applyLayoutViewportMetrics() {
  const viewportHeight = measureVisibleViewportHeight();
  const spacerHeight = measureAppBarSpacerHeight();
  if (viewportHeight > 0) {
    const layoutHeight = Math.max(220, Math.round(viewportHeight - spacerHeight));
    document.documentElement.style.setProperty("--map-layout-height", `${layoutHeight}px`);
  }
  document.documentElement.style.setProperty("--system-ui-bottom", "0px");
  requestAnimationFrame(() => {
    map.invalidateSize();
    recenterToLatestLocation();
  });
}

function scheduleSystemUiInsetStabilize() {
  applyLayoutViewportMetrics();
  window.setTimeout(applyLayoutViewportMetrics, 120);
  window.setTimeout(applyLayoutViewportMetrics, 360);
  window.setTimeout(applyLayoutViewportMetrics, 900);
}

function initSystemUiInsetSync() {
  scheduleSystemUiInsetStabilize();
  window.addEventListener("resize", scheduleSystemUiInsetStabilize);
  window.addEventListener("orientationchange", scheduleSystemUiInsetStabilize);
  window.addEventListener("focus", scheduleSystemUiInsetStabilize);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      scheduleSystemUiInsetStabilize();
    }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", scheduleSystemUiInsetStabilize);
    window.visualViewport.addEventListener("scroll", scheduleSystemUiInsetStabilize);
  }
}

map.on("zoomstart", () => {
  isZooming = true;
  suppressMapTapUntil = Date.now() + MAP_TAP_SUPPRESS_AFTER_ZOOM_MS;
});

map.on("zoomend", () => {
  isZooming = false;
  suppressMapTapUntil = Date.now() + MAP_TAP_SUPPRESS_AFTER_ZOOM_MS;
  if (tactileSessionCardLatLng) {
    positionTactileSessionCard(tactileSessionCardLatLng);
  }
});

map.on("move", () => {
  if (tactileSessionCardLatLng) {
    positionTactileSessionCard(tactileSessionCardLatLng);
  }
});

// 地点情報はGPS位置ではなく、利用者が現在見ている地図範囲に合わせて更新する。
// パン・ズーム中の連続リクエストを避けるため、操作終了後にまとめて取得する。
map.on("moveend", () => {
  if (!shouldShowRoadInfo()) return;
  window.clearTimeout(roadInfoViewportRefreshTimer);
  roadInfoViewportRefreshTimer = window.setTimeout(() => {
    loadAndShowRoadInfoPoints();
  }, 250);
});

// OSM点字ブロックはGPS位置ではなく、利用者が見ている地図範囲を基準に更新する。
// パン・ズーム中の連続要求を避け、操作終了500ms後に中央区画から取得する。
map.on("moveend zoomend", () => {
  if (!shouldShowOsmTactile()) return;
  window.clearTimeout(osmTactileViewportRefreshTimer);
  osmTactileViewportRefreshTimer = window.setTimeout(() => loadAndShowOsmTactileWays(), 500);
});

// ユーザーが地図に触れたら、復帰直後の自動中央追従抑止を解除する。
map.on("dragstart zoomstart", () => {
  suppressAutoCenterAfterReturn = false;
});

window.addEventListener("pagehide", () => {
  saveMapReturnCache();
});

// 地図タップ時の小さなポップアップに表示する文言（言語別）
const MAP_TAP_POPUP_TEXT = {
  ja: { lat: "緯度", lng: "経度", postRoad: "新しい地点情報の投稿" },
  en: { lat: "Lat", lng: "Lng", postRoad: "Post road info" },
  hi: { lat: "अक्षांश", lng: "देशांतर", postRoad: "सड़क जानकारी पोस्ट" },
};

function getMapTapPopupText() {
  const language = getCurrentLanguage();
  return MAP_TAP_POPUP_TEXT[language] || MAP_TAP_POPUP_TEXT.ja;
}
const ALPHA_TAP_ACTIONS = {
  ja:{title:"表示する内容を選ぶ",edit:"経路を編集",place:"この地点情報の詳細",path:"道情報の詳細を見る",
    editNamed:name=>`経路「${name}」を編集`,pathNamed:label=>`${label}の情報の詳細`,
    crowded:"地図を拡大してください",zoom:"この場所を拡大",more:n=>`ほか${n}件を表示`},
  en:{title:"Choose what to open",edit:"Edit route",place:"Details for this place",path:"View path details",
    crowded:"Please zoom in on the map",zoom:"Zoom in here",more:n=>`Show ${n} more`},
  hi:{title:"क्या खोलना है चुनें",edit:"मार्ग संपादित करें",place:"इस स्थान का विवरण",path:"पथ का विवरण देखें",
    crowded:"कृपया मानचित्र को ज़ूम करें",zoom:"इस जगह को ज़ूम करें",more:n=>`${n} और दिखाएँ`},
};
const ALPHA_TAP_VISIBLE_CHOICES=3;
const ALPHA_TAP_DETAIL_ZOOM=17;

function openAlphaMapTap(event, exact=null) {
  if(window.APP_CONFIG?.ENVIRONMENT!=="alpha"||!window.StepByRouteDisplay?.distanceToRecord)return false;
  if(shouldIgnoreMapTap(event))return true;
  const {lat,lng}=event?.latlng||{};
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return true;
  const point=map.latLngToContainerPoint(event.latlng);
  const project=latlng=>map.latLngToContainerPoint(latlng);
  const matchKey=entry=>entry.kind+":"+entry.id;
  const records=new Map();
  const collect=(record,original)=>{
    const key=matchKey(record);
    const hit=exact && key===matchKey(exact);
    const distance=hit?-1:window.StepByRouteDisplay.distanceToRecord(point,record.coords,project);
    if(!Number.isFinite(distance)||distance>24)return;
    const entry=records.get(key)||{...record,distance,routes:[]};
    entry.distance=Math.min(entry.distance,distance);
    if(original){
      if(!entry.open||entry.readOnly||entry.open===record.open){
        entry.open=record.open;entry.label=record.label;entry.readOnly=record.readOnly;
      }
    } else entry.routes=record.routes;
    records.set(key,entry);
  };
  const ordinaryLayers=[...osmTactileMarkers,...allRecordsMarkers,...roadInfoMarkers];
  for(const layer of ordinaryLayers) {
    if(layer.stepByTapRecord)collect(layer.stepByTapRecord,true);
  }
  for(const record of alphaRouteOverlay?.getRecords()||[])collect(record,false);
  const nearby=[...records.values()].sort((a,b)=>a.distance-b.distance);
  const routes=new Map();
  for(const record of nearby)for(const route of record.routes){
    if(!routes.has(route.id))routes.set(route.id,{...route,distance:record.distance});
  }
  const crowded=map.getZoom()<ALPHA_TAP_DETAIL_ZOOM;
  const popupText=getMapTapPopupText(),actions=ALPHA_TAP_ACTIONS[getCurrentLanguage()]||ALPHA_TAP_ACTIONS.ja;
  const content=document.createElement("div");
  content.className="map-tap-popup map-route-popup";
  L.DomEvent.disableScrollPropagation(content);
  const heading=document.createElement("div");
  heading.className="map-tap-popup-coords";
  heading.textContent=crowded?actions.crowded:nearby.length?actions.title:`${popupText.lat}: ${lat.toFixed(6)} / ${popupText.lng}: ${lng.toFixed(6)}`;
  content.append(heading);
  let popup;
  const makeButton=(text,action,close=true)=>{
    const button=document.createElement("button");
    button.type="button";
    button.className="map-tap-popup-btn";
    button.textContent=text;
    button.addEventListener("click",()=>{
      if(close)map.closePopup(popup);
      action();
    });
    return button;
  };
  const candidates=[];
  for(const route of routes.values())candidates.push({distance:route.distance,text:actions.editNamed?.(route.name)||actions.edit+": "+route.name,action:()=>{
    saveMapReturnCache();
    const params=new URLSearchParams({routeId:route.id});
    window.location.assign(AppPath.toApp(`/route/Index.html?${params}`));
  }});
  for(const record of nearby)candidates.push({distance:record.distance,
    text:(record.kind==="path"&&record.label&&actions.pathNamed?.(record.label))||actions[record.kind]+(record.label?"："+record.label:""),action:()=>{
    if(record.open)return record.open(event.latlng);
    if(record.kind==="place")return openMapPointDetails(record.id);
    // OSM管理状態が確定できない経路専用レイヤーからは詳細だけを閲覧する。
    openMapPathDetails(record.id,event.latlng);
  }});
  if(crowded){
    content.append(makeButton(actions.zoom,()=>map.setView([lat,lng],ALPHA_TAP_DETAIL_ZOOM)));
  } else {
    candidates.sort((a,b)=>a.distance-b.distance);
    const visible=candidates.slice(0,ALPHA_TAP_VISIBLE_CHOICES),extra=candidates.slice(ALPHA_TAP_VISIBLE_CHOICES);
    for(const candidate of visible)content.append(makeButton(candidate.text,candidate.action));
    if(extra.length){
      const more=makeButton(actions.more(extra.length),()=>{
        const buttons=extra.map(candidate=>makeButton(candidate.text,candidate.action));
        more.replaceWith(...buttons);
        buttons[0]?.focus();
        popup.update();
      },false);
      content.append(more);
    }
    content.append(makeButton(popupText.postRoad,()=>{
    const params=new URLSearchParams({lat,lng});
    saveMapReturnCache();
    window.location.assign(AppPath.toApp(`/post_road/Index.html?${params}`));
    }));
  }
  popup=L.popup({closeOnClick:true,autoClose:true,autoPan:false,maxWidth:280})
    .setLatLng([lat,lng]).setContent(content).openOn(map);
  alphaMapTapPopup=popup;
  return true;
}

// 地図タップ時：直接画面遷移せず、緯度経度と「地点情報の投稿」ボタンを持つ
// 小さなポップアップを開く。ボタン押下で /post_road/Index.html へ遷移する。
map.on("click", (event) => {
  if(openAlphaMapTap(event))return;
  if (shouldIgnoreMapTap(event)) {
    return;
  }

  const lat = Number(event?.latlng?.lat);
  const lng = Number(event?.latlng?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return;
  }

  const text = getMapTapPopupText();
  const html = `
    <div class="map-tap-popup">
      <div class="map-tap-popup-coords">
        <div>${escapeHtml(text.lat)}: ${lat.toFixed(6)}</div>
        <div>${escapeHtml(text.lng)}: ${lng.toFixed(6)}</div>
      </div>
      <button
        type="button"
        class="map-tap-popup-btn"
        data-map-tap-post-road
        data-lat="${lat}"
        data-lng="${lng}"
      >${escapeHtml(text.postRoad)}</button>
    </div>
  `;

  L.popup({ closeOnClick: true, autoClose: true, autoPan: false })
    .setLatLng([lat, lng])
    .setContent(html)
    .openOn(map);
});

// ポップアップ内の「地点情報の投稿」ボタン押下を委譲で受け取る。
document.addEventListener("click", (e) => {
  const target = e && e.target && typeof e.target.closest === "function"
    ? e.target.closest("[data-map-tap-post-road]")
    : null;
  if (!target) return;
  const lat = target.getAttribute("data-lat");
  const lng = target.getAttribute("data-lng");
  if (!lat || !lng) return;
  const params = new URLSearchParams({ lat, lng });
  saveMapReturnCache();
  window.location.assign(AppPath.toApp(`/post_road/Index.html?${params.toString()}`));
});

initMapControlsPanelGesture();
initSystemUiInsetSync();
window.addEventListener("pageshow", () => {
  scheduleSystemUiInsetStabilize();
  refreshMapDisplaySettings();
  applyMapInfoVisibility();
});

// UUID v4 生成関数
// 記録セッションの管理と軌跡生成に使う内部ユーティリティ群。
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

async function loadCurrentUserId() {
  try {
    const res = await authFetch("/auth/me", { cache: "no-store" });
    if (res.status === 401 || res.status === 403) {
      logMapEvent("map_auth_required", {
        category: "auth",
        level: "warn",
        path: "/auth/me",
        method: "GET",
        status: res.status,
        message: "Map bootstrap detected unauthorized session",
      });
      clearAccessToken();
      window.location.replace(AppPath.toApp("/auth/login.html"));
      throw new Error("unauthorized");
    }
    if (!res.ok) {
      logMapEvent("map_user_id_load_deferred", {
        category: "auth",
        level: "warn",
        path: "/auth/me",
        method: "GET",
        status: res.status,
        message: "Map bootstrap could not confirm user id, continuing without it",
      });
      currentUserId = null;
      return;
    }
    const payload = await res.json();
    const userId = payload && payload.user ? Number(payload.user.userId) : NaN;
    if (!Number.isFinite(userId) || userId <= 0) {
      clearAccessToken();
      window.location.replace(AppPath.toApp("/auth/login.html"));
      throw new Error("invalid_user");
    }
    currentUserId = userId;
    if (recordUploadQueue) void recordUploadQueue.flush();
  } catch (error) {
    const isTemporaryError = window.AuthToken && typeof window.AuthToken.isTemporaryError === "function"
      ? window.AuthToken.isTemporaryError(error)
      : false;
    if (isTemporaryError) {
      logMapEvent("map_user_id_load_deferred", {
        category: "auth",
        level: "warn",
        path: "/auth/me",
        method: "GET",
        message: error && error.message ? String(error.message) : "temporary auth error",
      });
      currentUserId = null;
      return;
    }
    throw error;
  }
}

async function requireOsmConnectionBeforeMapUse() {
  // OSM edits use the StepBy-managed account on the server.
  // Individual users authenticate to StepBy with Google only.
  return true;
}

function updateRecordButton() {
  if (recordActionBtn) {
    // 一時停止中は「記録終了」を受け付けない。再開後にだけ終了できるようにする。
    recordActionBtn.disabled = Boolean(recordPaused || isHandlingRecordToggle || isHandlingPauseToggle);
    recordActionBtn.setAttribute("aria-pressed", recordEnabled ? "true" : "false");
    recordActionBtn.classList.toggle("is-recording", recordEnabled);
    const startLabel = recordActionBtn.dataset.startLabel || "記録";
    const stopLabel = recordActionBtn.dataset.stopLabel || "記録終了";
    const currentLabel = recordEnabled ? stopLabel : startLabel;
    recordActionBtn.setAttribute("aria-label", currentLabel);
    if (recordActionTextEl) {
      recordActionTextEl.textContent = currentLabel;
    }
  }
  if (recordActionIconEl) {
    recordActionIconEl.classList.toggle("record-action-icon-circle", !recordEnabled);
    recordActionIconEl.classList.toggle("record-action-icon-square", recordEnabled);
  }
  if (pauseActionBtn) {
    pauseActionBtn.disabled = !recordEnabled;
    pauseActionBtn.setAttribute("aria-disabled", recordEnabled ? "false" : "true");
    pauseActionBtn.setAttribute("aria-pressed", recordPaused ? "true" : "false");
    const pauseLabel = pauseActionBtn.dataset.pauseLabel || "一時停止";
    const resumeLabel = pauseActionBtn.dataset.resumeLabel || "記録再開";
    const nextLabel = recordPaused ? resumeLabel : pauseLabel;
    pauseActionBtn.setAttribute("aria-label", nextLabel);
    if (pauseActionTextEl) {
      pauseActionTextEl.textContent = nextLabel;
    }
  }
  if (pauseActionIconEl) {
    pauseActionIconEl.classList.toggle("play-icon", recordPaused);
    if (recordPaused) {
      pauseActionIconEl.innerHTML = '<span class="play-triangle"></span>';
    } else {
      pauseActionIconEl.innerHTML = '<span class="pause-bar"></span><span class="pause-bar"></span>';
    }
  }
}

function isRecordingActive() {
  return Boolean(recordEnabled && !recordPaused && currentSessionId);
}

function getTraceSourcePoints(snappedPoints, rawPoints) {
  // 最終経路は端末が残した完全な生GPS列から再計算する。非同期のリアルタイム
  // マッチ結果はMacのChrome/Safariで欠けることがあるため、補助としてだけ使う。
  const sourcePoints = IS_MAC_DESKTOP_BROWSER
    ? (rawPoints.length >= 2 ? rawPoints : snappedPoints)
    : (snappedPoints.length >= 2 ? snappedPoints : rawPoints);
  return sourcePoints.filter(
    (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng)
  );
}

function getCurrentSessionTracePoints() {
  return getTraceSourcePoints(currentSessionSnappedPoints, currentSessionRawPoints);
}

function getAllRecordingTracePoints() {
  return getTraceSourcePoints(recordedSnappedPoints, recordedRawPoints);
}

function clearCurrentSessionPoints() {
  currentSessionRawPoints = [];
  currentSessionSnappedPoints = [];
  currentSessionRawStartIndex = recordedRawPoints.length;
  currentSessionSnappedStartIndex = recordedSnappedPoints.length;
}

function rollbackCurrentSessionPointsFromRecording() {
  recordedRawPoints = recordedRawPoints.slice(0, currentSessionRawStartIndex);
  recordedSnappedPoints = recordedSnappedPoints.slice(0, currentSessionSnappedStartIndex);
  clearCurrentSessionPoints();
}

// 記録状態を localStorage に永続化する。post_road 等の他画面が記録継続のために参照する。
const RECORDING_STATE_KEY = "recordingState.v1";
function saveRecordingStateToStorage() {
  try {
    if (recordEnabled && currentSessionId) {
      localStorage.setItem(RECORDING_STATE_KEY, JSON.stringify({
        recordEnabled: true,
        recordPaused: Boolean(recordPaused),
        currentSessionId,
        rawPoints: recordedRawPoints.slice(-5000),
        sessionIds: recordingSessionIds.slice(),
        currentSessionRawStartIndex: Math.max(0, currentSessionRawStartIndex - Math.max(0, recordedRawPoints.length - 5000)),
        savedAt: Date.now(),
      }));
    } else {
      localStorage.removeItem(RECORDING_STATE_KEY);
    }
  } catch (e) {}
}

function resetRecordingState() {
  recordEnabled = false;
  recordPaused = false;
  currentSessionId = null;
  currentSessionStartedAt = null;
  recordedRawPoints = [];
  recordedSnappedPoints = [];
  clearCurrentSessionPoints();
  recordingSessionIds = [];
  saveRecordingStateToStorage();
}

function markTrailDotsAsIdle() {
  trail.forEach((dot) => {
    dot.setStyle({ color: "#111", fillColor: "#111" });
  });
}

function appendUniquePoint(points, lat, lng) {
  const last = points[points.length - 1];
  if (!last || last.lat !== lat || last.lng !== lng) {
    points.push({ lat, lng });
  }
}

async function startRecordingSession() {
  currentSessionId = generateUUID();
  currentSessionStartedAt = new Date().toISOString();
  clearCurrentSessionPoints();
  recordingSessionIds.push(currentSessionId);
  saveRecordingStateToStorage();
  await postSessionLifecycle("start", {
    sessionId: currentSessionId,
    startedAt: currentSessionStartedAt,
  });
  console.log(`[Record] Started recording session=${currentSessionId}`);
  saveRecordingStateToStorage();
}

async function cancelRecordingSessions(sessionIds) {
  const uniqueSessionIds = [...new Set(sessionIds.filter(Boolean))];
  for (const sessionId of uniqueSessionIds) {
    try {
      await postSessionLifecycle("cancel", { sessionId });
    } catch (err) {
      console.error(`[Record] Failed to cancel session=${sessionId}:`, err);
    }
  }
}

function postSessionLifecycle(action, payload) {
  return authFetch(`/api/session/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
    .then(async (res) => {
      if (!res.ok) {
        await throwRecordingResponseError(res, `session ${action} failed: ${res.status}`);
      }
      return res.json();
    })
    .catch((err) => {
      console.error(`[Session] ${action} error:`, err);
      throw err;
    });
}

function extractTraceCoordinates(data, rawShape) {
  if (data && Array.isArray(data.edges) && data.edges.length > 0) {
    let allCoords = [];
    data.edges.forEach((edge) => {
      if (!edge || !edge.shape) {
        return;
      }
      const edgeCoords = decodePolyline(edge.shape, 6);
      if (allCoords.length > 0 && edgeCoords.length > 0) {
        const lastPoint = allCoords[allCoords.length - 1];
        const firstPoint = edgeCoords[0];
        if (lastPoint[0] === firstPoint[0] && lastPoint[1] === firstPoint[1]) {
          allCoords = allCoords.concat(edgeCoords.slice(1));
          return;
        }
      }
      allCoords = allCoords.concat(edgeCoords);
    });
    if (allCoords.length > 1) {
      return allCoords;
    }
  }

  if (data && data.shape) {
    const decoded = decodePolyline(data.shape, 6);
    if (decoded.length > 1) {
      return decoded;
    }
  }

  if (data && Array.isArray(data.matched_points) && data.matched_points.length > 1) {
    return data.matched_points
      .map((p) => [Number(p.lat), Number(p.lon)])
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
  }

  // マッチング結果がない場合に、生座標を経路として返してはいけない。
  return [];
}

function requestTraceData(shape, { sessionId = null, persist = false } = {}) {
  const requestBody = {
    shape,
    costing: "pedestrian",
    shape_match: "map_snap",
  };
  if (persist && sessionId) {
    requestBody.sessionId = sessionId;
    requestBody.source = "valhalla";
  }

  return authFetch("/api/trace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestBody),
  }).then((res) => {
    if (!res.ok) {
      throw new Error(`trace failed: ${res.status}`);
    }
    return res.json();
  });
}

function requestRawTraceData(sessionId, rawPoints) {
  return authFetch("/api/trace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId,
      source: "browser_raw",
      raw_points: (rawPoints || []).map((point) => ({
        lat: Number(point.lat),
        lon: Number(point.lng),
        accuracy: Number.isFinite(Number(point.accuracy)) ? Number(point.accuracy) : null,
      })),
    }),
  }).then(async (res) => {
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.error || `raw trace failed: ${res.status}`);
    return payload;
  });
}

function recordingResponseError(response, payload = {}, message = `HTTP ${response.status}`) {
  const error = new Error(message);
  error.status = response.status;
  error.retryable = response.status >= 500 || response.status === 408 || response.status === 429;
  const header = response.headers && response.headers.get("Retry-After");
  const seconds = header !== null && header !== undefined && String(header).trim() !== "" ? Number(header) : NaN;
  const headerDelay = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000
    : header ? Math.max(0, Date.parse(header) - Date.now()) : 0;
  const payloadSeconds = Number(payload.retryAfterSeconds);
  error.retryAfterMs = Math.max(Number.isFinite(headerDelay) ? headerDelay : 0,
    Number.isFinite(payloadSeconds) && payloadSeconds >= 0 ? payloadSeconds * 1000 : 0);
  return error;
}

async function throwRecordingResponseError(response, message) {
  const payload = await response.json().catch(() => ({}));
  throw recordingResponseError(response, payload, message);
}

function requestBrowserTraceData(osmPreview, sessionId, matchedTracePoints) {
  const coordinates = osmPreview.segments.flatMap((segment, segmentIndex) =>
    segment.coordinates.slice(segmentIndex > 0 ? 1 : 0).map(([lng, lat]) => ({ lat, lon: lng })));
  return authFetch("/api/trace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId,
      source: "browser",
      route_confirmed: osmPreview.routeConfirmed === true,
      // APIの互換フィールド名はraw_pointsだが、送る値は表示・保存と同じ
      // マップマッチ済み座標に限定する。生GPSはブラウザ内の計算入力に留める。
      raw_points: (matchedTracePoints || []).map((point) => ({
        lat: Number(point.lat),
        lon: Number(point.lng),
        accuracy: Number.isFinite(Number(point.accuracy)) ? Number(point.accuracy) : null,
      })),
      matched_points: coordinates,
      matched_samples: (osmPreview.matchedSamples || []).map((sample) => ({
        lat: Number(sample.lat),
        lon: Number(sample.lon),
        way_id: Number(sample.wayId),
        confidence: Number.isFinite(Number(sample.distance)) ? 1 / (1 + Math.max(0, Number(sample.distance))) : null,
      })),
      way_segments: osmPreview.segments.map((segment) => ({
        way_id: segment.wayId,
        way_version: segment.wayVersion,
        node_ids: segment.nodes,
        full_coordinates: segment.fullCoordinates,
        segment_from: segment.from,
        segment_to: segment.to,
        original_tags: segment.tags || {},
        relations: segment.relations || [],
        side: segment.side || null,
        planned_tags: isIndependentOsmWalkway(segment)
          ? { tactile_paving: "yes" }
          : { [`sidewalk:${segment.side}:tactile_paving`]: "yes" },
      })),
      edges: osmPreview.segments.map((segment) => ({ way_id: segment.wayId })),
    }),
  }).then(async (res) => {
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw recordingResponseError(res, payload, payload.error || `browser trace failed: ${res.status}`);
    return payload;
  });
}

// trace_attributesでフィッティングしてマップに表示
function processAndDisplayTrace(sessionId = null, sourcePoints = null, osmPreview = null) {
  const tracePoints = Array.isArray(sourcePoints) && sourcePoints.length > 0
    ? sourcePoints
    : getAllRecordingTracePoints();
  if (tracePoints.length < 2) {
    console.log("[processAndDisplayTrace] Not enough points:", tracePoints.length);
    alert("記録されたポイントが少なすぎます（最低2点必要）");
    return Promise.resolve(null);
  }

  const shape = tracePoints.map((p) => ({ lat: p.lat, lon: p.lng }));
  const traceRequest = sessionId && osmPreview
    ? requestBrowserTraceData(osmPreview, sessionId, tracePoints)
    : requestTraceData(shape, { sessionId, persist: Boolean(sessionId) });
  return traceRequest
    .then((data) => {
      const coords = extractTraceCoordinates(data, shape);
      displayTraceLine(coords);
      return { data, coords };
    })
    .catch((err) => {
      console.error("[processAndDisplayTrace] Error:", err);
      alert(`トレース処理に失敗しました: ${err.message}`);
      return null;
    });
}

// 黄緑の線を表示
// 長さ0でも架空の経路は足さず、線幅と同じ直径の点で表示する。
// 確認画面・保存直後・再読込で同じ描画規則を使う。
function createRecordedPathLayer(coordinates, options = {}) {
  const stationary = coordinates.every(point => point[0] === coordinates[0][0] && point[1] === coordinates[0][1]);
  if (!stationary) return L.polyline(coordinates, options);
  return L.circleMarker(coordinates[0], {
    ...options,
    radius: (options.weight || 4) / 2,
    stroke: false,
    fill: true,
    fillColor: options.color,
    fillOpacity: options.opacity == null ? 1 : options.opacity,
  });
}

function displayTraceLine(coordinates) {
  // 前回の線を削除
  if (tracePolyline) {
    map.removeLayer(tracePolyline);
    tracePolyline = null;
  }
  
  if (coordinates.length > 1) {
    tracePolyline = createRecordedPathLayer(coordinates, {
      color: "#00b050",
      weight: 4,
      opacity: 0.8,
    }).addTo(map);
    console.log(`[displayTraceLine] Displayed trace with ${coordinates.length} points`);
  }
}

function normalizeTactileTags(rawTags) {
  return (Array.isArray(rawTags) ? rawTags : [])
    .map((tag, index) => {
      if (!tag || typeof tag !== "object") {
        return null;
      }
      const idNum = Number(tag.id ?? tag.tagId ?? tag.tag_id);
      const id = Number.isInteger(idNum) && idNum > 0 ? idNum : null;
      const code = String(tag.code ?? tag.tagCode ?? tag.tag_code ?? `tag_${index}`).trim();
      const label = String(tag.labelJa ?? tag.label_ja ?? tag.label ?? "").trim();
      if (!id || !code || !label) {
        return null;
      }
      return {
        id, code, label,
        osmExportable: Boolean(tag.osmExportable ?? tag.osm_exportable),
        displayColor: String(tag.displayColor ?? tag.display_color ?? "red"),
        systemDefined: Boolean(tag.systemDefined ?? tag.system_defined),
      };
    })
    .filter(Boolean);
}

function parseIsProStatus(payload) {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  if (typeof payload.isPro === "boolean") {
    return payload.isPro;
  }
  if (typeof payload.is_pro === "boolean") {
    return payload.is_pro;
  }
  if (payload.data && typeof payload.data === "object") {
    if (typeof payload.data.isPro === "boolean") {
      return payload.data.isPro;
    }
    if (typeof payload.data.is_pro === "boolean") {
      return payload.data.is_pro;
    }
  }
  return null;
}

async function loadCurrentUserProStatus() {
  isCurrentUserPro = false;
  try {
    const res = await authFetch("/api/pro-status", { cache: "no-store" });
    if (!res.ok) {
      return;
    }
    const payload = await res.json().catch(() => null);
    const parsed = parseIsProStatus(payload);
    if (typeof parsed === "boolean") {
      isCurrentUserPro = parsed;
    }
  } catch {
    isCurrentUserPro = false;
  }
  document.documentElement.classList.toggle("is-pro-mode", isCurrentUserPro);
  if (window.APP_CONFIG?.ENVIRONMENT === "alpha") {
    updateAlphaPrivateMapControl();
    for (const id of ["alpha-route-panel"]) {
      const panel = document.getElementById(id);
      if (panel) {
        panel.hidden = !isCurrentUserPro;
        if (!isCurrentUserPro) panel.open = false;
      }
    }
  }
  const badge = document.getElementById("map-pro-badge");
  if (badge) badge.hidden = !isCurrentUserPro;
}

function getSelectedTraceTags() {
  return traceTagOptions.filter((tag) => selectedTraceTagIds.has(tag.id));
}

function isCurrentRecordingOsmEligible() {
  return !isCurrentUserPro || getSelectedTraceTags().some((tag) => tag.osmExportable);
}

function setTraceTagError(message) {
  if (!traceTagErrorEl) {
    return;
  }
  const text = String(message || "").trim();
  traceTagErrorEl.textContent = text;
  traceTagErrorEl.classList.toggle("hidden", !text);
}

function getVisibleTraceTags() {
  const query = traceTagSearchEl ? traceTagSearchEl.value.trim().toLowerCase() : "";
  if (!query) {
    return traceTagOptions.slice();
  }
  return traceTagOptions.filter((tag) => tag.label.toLowerCase().includes(query));
}

function renderTraceTagSelected() {
  if (!traceTagSelectedEl) {
    return;
  }
  const text = getTraceTagText();
  const selectedTags = traceTagOptions.filter((tag) => selectedTraceTagIds.has(tag.id));
  if (selectedTags.length === 0) {
    traceTagSelectedEl.innerHTML = `<div class="trace-tag-selected-empty">${escapeHtml(text.noSelection)}</div>`;
    return;
  }
  traceTagSelectedEl.innerHTML = selectedTags
    .map((tag) => `<button type="button" class="trace-tag-item" data-remove-tag-id="${tag.id}">${escapeHtml(tag.label)} ×</button>`)
    .join("");
}

function renderTraceTagList() {
  if (!traceTagListEl) {
    return;
  }
  const text = getTraceTagText();
  const visibleTags = getVisibleTraceTags();
  if (visibleTags.length === 0) {
    traceTagListEl.innerHTML = `<div class="trace-tag-list-empty">${escapeHtml(text.noMatch)}</div>`;
    return;
  }
  traceTagListEl.innerHTML = visibleTags
    .map((tag) => `<button type="button" class="trace-tag-option" data-tag-id="${tag.id}">${escapeHtml(tag.label)} <small>${escapeHtml(tag.osmExportable ? text.publicScope : text.privateScope)}</small></button>`)
    .join("");
}

function renderTraceTagUi() {
  renderTraceTagSelected();
  renderTraceTagList();
  const publication = document.getElementById("alpha-trace-publication");
  if (publication && window.APP_CONFIG?.ENVIRONMENT === "alpha") {
    publication.hidden = false;
    window.StepByRefreshAlphaTracePublication?.();
  }
}

let alphaTraceTagRequest = null;
async function fetchTactileTags() {
  const path = "/api/tactile-tags?activeOnly=1";
  const alpha = window.APP_CONFIG?.ENVIRONMENT === "alpha";
  const res = alpha ? await fetchStepByMapLayer(path, () => true) : await authFetch(path, {cache:"no-store"});
  if (!res.ok) {
    throw new Error(`tactile_tags_fetch_failed:${res.status}`);
  }
  const payload = await res.json().catch(() => ({}));
  const tags = normalizeTactileTags(payload && payload.tags);
  if (alpha && !tags.length) throw new Error("tactile_tags_empty");
  traceTagOptions = tags;
}

function loadAlphaTraceTags() {
  if (!alphaTraceTagRequest) {
    alphaTraceTagRequest = fetchTactileTags().finally(() => {alphaTraceTagRequest = null;});
  }
  return alphaTraceTagRequest;
}

function renderAlphaTraceTagRecovery() {
  const errorBox = document.getElementById("trace-tag-error");
  setTraceTagError("タグを取得できませんでした。記録を取り消さずに再試行できます。");
  if (!errorBox) return;
  document.getElementById("alpha-trace-tag-retry")?.remove();
  const retry = document.createElement("button");
  retry.id = "alpha-trace-tag-retry";
  retry.type = "button";
  retry.textContent = "タグを再読み込み";
  retry.onclick = async () => {
    retry.disabled = true;
    try {
      await loadAlphaTraceTags();
      retry.remove();
      setTraceTagError("");
      renderTraceTagUi();
    } catch {
      retry.disabled = false;
    }
  };
  errorBox.after(retry);
}

function buildTagCode(labelJa) {
  const base = String(labelJa || "")
    .normalize("NFKD")
    .replace(/[^\x00-\x7F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const seed = Date.now().toString(36);
  return `user_${base || "tag"}_${seed}`.slice(0, 64);
}

async function createTactileTag(labelJa) {
  const body = {
    code: buildTagCode(labelJa),
    labelJa,
    sortOrder: 0,
    isActive: true,
  };
  const res = await authFetch("/api/tactile-tags", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`create_tactile_tag_failed:${res.status}`);
  }
  const payload = await res.json().catch(() => ({}));
  const normalized = normalizeTactileTags(payload && payload.tag ? [payload.tag] : []);
  if (normalized.length === 0) {
    throw new Error("invalid_created_tactile_tag");
  }
  const tag = normalized[0];
  const existingIndex = traceTagOptions.findIndex((item) => item.id === tag.id);
  if (existingIndex >= 0) {
    traceTagOptions[existingIndex] = tag;
  } else {
    traceTagOptions.push(tag);
  }
  selectedTraceTagIds.add(tag.id);
}

function initTraceTagUiEvents() {
  if (traceTagSearchEl) {
    traceTagSearchEl.addEventListener("input", () => {
      setTraceTagError("");
      renderTraceTagList();
    });
    traceTagSearchEl.addEventListener("keydown", async (event) => {
      if (event.key !== "Enter") {
        return;
      }
      event.preventDefault();
      const raw = traceTagSearchEl.value.trim();
      if (!raw) {
        return;
      }
      const existing = traceTagOptions.find((tag) => tag.label === raw);
      if (existing) {
        selectedTraceTagIds.add(existing.id);
        traceTagSearchEl.value = "";
        setTraceTagError("");
        renderTraceTagUi();
        return;
      }
      try {
        await createTactileTag(raw);
        traceTagSearchEl.value = "";
        setTraceTagError("");
        renderTraceTagUi();
      } catch (err) {
        console.warn("[trace_confirm] create tactile tag failed:", err);
        setTraceTagError(getTraceTagText().addTagFailed);
      }
    });
  }

  if (traceTagListEl) {
    traceTagListEl.addEventListener("click", (event) => {
      const target = event.target instanceof HTMLElement ? event.target.closest("[data-tag-id]") : null;
      if (!target) {
        return;
      }
      const tagId = Number(target.getAttribute("data-tag-id"));
      if (!Number.isInteger(tagId)) {
        return;
      }
      if (selectedTraceTagIds.has(tagId)) {
        selectedTraceTagIds.delete(tagId);
      } else {
        selectedTraceTagIds.add(tagId);
      }
      setTraceTagError("");
      renderTraceTagUi();
    });
  }

  if (traceTagSelectedEl) {
    traceTagSelectedEl.addEventListener("click", (event) => {
      const target = event.target instanceof HTMLElement ? event.target.closest("[data-remove-tag-id]") : null;
      if (!target) {
        return;
      }
      const tagId = Number(target.getAttribute("data-remove-tag-id"));
      if (!Number.isInteger(tagId)) {
        return;
      }
      selectedTraceTagIds.delete(tagId);
      setTraceTagError("");
      renderTraceTagUi();
    });
  }
}

async function prepareTraceTagModal() {
  if (!traceTagPanelEl) {
    return;
  }
  selectedTraceTagIds.clear();
  document.getElementById("alpha-trace-tag-retry")?.remove();
  setTraceTagError("");
  if (traceTagSearchEl) {
    traceTagSearchEl.value = "";
  }
  if (!isCurrentUserPro) {
    traceTagPanelEl.classList.add("hidden");
    if (traceMemoPanelEl) {
      traceMemoPanelEl.classList.add("hidden");
    }
    if (traceMemoInputEl) {
      traceMemoInputEl.value = "";
    }
    return;
  }
  traceTagPanelEl.classList.remove("hidden");
  if (traceMemoPanelEl) {
    traceMemoPanelEl.classList.remove("hidden");
  }
  if (traceMemoInputEl) {
    traceMemoInputEl.value = "";
  }
  if (window.APP_CONFIG?.ENVIRONMENT === "alpha") {
    // 取得済みのタグがあれば直ちに選択可能にする。更新失敗で消さない。
    if (traceTagOptions.length) {
      renderTraceTagUi();
      return;
    }
    try {
      await loadAlphaTraceTags();
      renderTraceTagUi();
    } catch (error) {
      console.warn("[trace_confirm] alpha tag list unavailable", error.message);
      renderTraceTagUi();
      renderAlphaTraceTagRecovery();
    }
    return;
  }
  try {
    await Promise.race([
      fetchTactileTags(),
      new Promise((_, reject) => {
        window.setTimeout(() => reject(new Error("tactile_tags_fetch_timeout")), 10000);
      }),
    ]);
    renderTraceTagUi();
  } catch (err) {
    console.error("[trace_confirm] tactile tags fetch failed:", err);
    traceTagOptions = [];
    renderTraceTagUi();
    setTraceTagError(getTraceTagText().loadFailed || "タグを読み込めませんでした。キャンセルして、もう一度お試しください。");
  }
}

async function saveSessionTags(sessionIds, fixedTagIds = null) {
  const uniqueSessionIds = [...new Set((sessionIds || []).filter(Boolean))];
  const selectedTags = Array.isArray(fixedTagIds)
    ? [...new Set(fixedTagIds.map(Number).filter(Number.isFinite))].map((id) => ({ id }))
    : traceTagOptions.filter((tag) => selectedTraceTagIds.has(tag.id));
  for (const sessionId of uniqueSessionIds) {
    for (const tag of selectedTags) {
      const res = await authFetch("/api/session-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, tagId: tag.id }),
      });
      if (!res.ok) {
        await throwRecordingResponseError(res, `session_tag_save_failed:${res.status}`);
      }
    }
  }
}

// 一般モードの記録は、利用者にタグ選択を求めず標準の点字ブロックタグを付ける。
// これにより保存済み経路が一般モード用の表示フィルターから消えない。
async function resolveDefaultTactileTagId() {
  let defaultTag = traceTagOptions.find((tag) => tag.code === "tactile_paving");
  if (!defaultTag) {
    await fetchTactileTags();
    defaultTag = traceTagOptions.find((tag) => tag.code === "tactile_paving");
  }
  if (!defaultTag) {
    const error = new Error("default_tactile_tag_unavailable");
    error.retryable = true;
    throw error;
  }
  return defaultTag.id;
}

async function saveSessionMemo(sessionIds, memo) {
  const uniqueSessionIds = [...new Set((sessionIds || []).filter(Boolean))];
  for (const sessionId of uniqueSessionIds) {
    const res = await authFetch("/api/session/memo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        memo,
      }),
    });
    if (!res.ok) {
      await throwRecordingResponseError(res, `session_memo_save_failed:${res.status}`);
    }
  }
}

function closeTraceConfirmModal() {
  if (traceConfirmModalEl) {
    traceConfirmModalEl.classList.add("hidden");
  }
  if (traceConfirmPathLayer && traceConfirmMap) {
    traceConfirmMap.removeLayer(traceConfirmPathLayer);
    traceConfirmPathLayer = null;
  }
  if (traceConfirmMap) {
    traceConfirmMap.remove();
    traceConfirmMap = null;
  }
  traceConfirmModalEl?.classList.remove("is-preparing");
}

function showTraceConfirmPreparing() {
  if (!traceConfirmModalEl) return;
  closeTraceConfirmModal();
  if (traceConfirmTitleEl) traceConfirmTitleEl.textContent = "経路を確認しています…";
  traceConfirmOkBtn.disabled = true;
  traceConfirmCancelBtn.disabled = true;
  traceConfirmModalEl.classList.add("is-preparing");
  traceConfirmModalEl.classList.remove("hidden");
}

function isIndependentOsmWalkway(segment) {
  const tags = segment && segment.tags || {};
  return ["footway", "path", "pedestrian", "steps", "corridor"].includes(String(tags.highway || "").toLowerCase()) ||
    String(tags.footway || "").toLowerCase() === "sidewalk";
}

async function saveOsmSplitDraft(osmPreview, recordId) {
  const response = await authFetch("/api/osm/split-plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: "StepByによる点字ブロック記録",
      segments: osmPreview.segments.map((segment) => ({
        wayId: segment.wayId,
        wayVersion: segment.wayVersion,
        tags: segment.tags,
        nodes: segment.nodes,
        fullCoordinates: segment.fullCoordinates,
        relations: segment.relations || [],
        side: segment.side || null,
        from: segment.from,
        to: segment.to,
      })),
      recordId,
      clientContext: { ui: "UI0", previewOnly: false, osmWriteRequested: false, authorization: "administrator_review_required", automaticDraft: true },
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = recordingResponseError(response, result, result.error || `HTTP ${response.status}`);
    error.code = result.error || `HTTP_${response.status}`;
    error.status = response.status;
    error.retryable = response.status >= 500 || response.status === 408 || response.status === 429;
    throw error;
  }
  return result;
}

function openTraceConfirmModal(coordinates, osmPreview = null) {
  return new Promise((resolve) => {
    if (!traceConfirmModalEl || !traceConfirmMapEl || !traceConfirmOkBtn || !traceConfirmCancelBtn) {
      resolve("cancel");
      return;
    }

    const setupAndBind = async () => {
      // 通信を伴うPROタグ取得より先に確認画面を表示する。タグAPIが遅延しても、
      // 記録停止後に画面が何も出ず、記録ボタンだけが無効に見える状態にしない。
      traceConfirmModalEl.classList.remove("hidden");
      traceConfirmModalEl.classList.remove("is-preparing");
      if (traceConfirmTitleEl) traceConfirmTitleEl.textContent = "この経路で保存しますか";
      traceConfirmCancelBtn.disabled = false;
      traceConfirmMap = L.map(traceConfirmMapEl, { zoomControl: true });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(traceConfirmMap);

      const stationary = coordinates.every(point => point[0] === coordinates[0][0] && point[1] === coordinates[0][1]);
      traceConfirmPathLayer = createRecordedPathLayer(coordinates, {
        color: "#00b050",
        weight: 4,
        opacity: 0.65,
      }).addTo(traceConfirmMap);
      if (stationary) traceConfirmMap.setView(coordinates[0], 19);
      else traceConfirmMap.fitBounds(traceConfirmPathLayer.getBounds(), { padding: [20, 20] });

      const cleanupAndResolve = (result) => {
        traceConfirmOkBtn.removeEventListener("click", onOk);
        traceConfirmCancelBtn.removeEventListener("click", onCancel);
        closeTraceConfirmModal();
        resolve(result);
      };

      const alpha = window.APP_CONFIG?.ENVIRONMENT === "alpha";
      let readPublicationLevel = null;
      const publicationMount = document.getElementById("alpha-trace-publication");
      if (publicationMount) publicationMount.hidden = true;
      const onOk = () => {
        if (traceConfirmOkBtn.disabled) {
          return;
        }
        if (isCurrentUserPro && selectedTraceTagIds.size === 0) {
          setTraceTagError(getTraceTagText().requiredForPro);
          return;
        }
        setTraceTagError("");
        // 道路網への確定に失敗した記録は生座標だけを安全に保存し、
        // OSM変更案にはしない。管理者側で後から再マップマッチングできる。
        const osmEligible = Boolean(osmPreview) && isCurrentRecordingOsmEligible();
        const publicationLevel = alpha ? (osmEligible ? readPublicationLevel?.() : 0) : undefined;
        if (alpha && publicationLevel === undefined) {
          setTraceTagError("公開設定を取得できませんでした。キャンセルして、もう一度お試しください。");
          return;
        }
        const sharePeerId = alpha ? document.getElementById("alpha-trace-share-peer")?.value || undefined : undefined;
        cleanupAndResolve({ action: "ok", osmEligible, publicationLevel, sharePeerId });
      };
      const onCancel = () => cleanupAndResolve({ action: "cancel" });

      traceConfirmOkBtn.addEventListener("click", onOk);
      traceConfirmCancelBtn.addEventListener("click", onCancel);

      // PROモードではタグの読み込み完了まで保存を待つ。キャンセル操作は常に可能。
      traceConfirmOkBtn.disabled = alpha || Boolean(isCurrentUserPro);
      try {
        const publication = alpha ? window.StepByAlphaTracePublication?.(
          isCurrentUserPro, () => Boolean(osmPreview) && isCurrentRecordingOsmEligible()
        ) : null;
        await prepareTraceTagModal();
        readPublicationLevel = await publication;
      } finally {
        traceConfirmOkBtn.disabled = false;
      }

      setTimeout(() => {
        if (traceConfirmMap) {
          traceConfirmMap.invalidateSize();
        }
      }, 0);
    };

    setupAndBind().catch((err) => {
      console.error("[trace_confirm] modal setup failed:", err);
      closeTraceConfirmModal();
      resolve({ action: "error", error: err });
    });
  });
}

async function persistCurrentSessionWithoutConfirmation(osmPreview = null) {
  if (!currentSessionId) {
    return { success: true, skipped: true };
  }
  const sessionId = currentSessionId;
  const tracePoints = getCurrentSessionTracePoints();
  if (tracePoints.length < 2) {
    await postSessionLifecycle("cancel", { sessionId });
    recordingSessionIds = recordingSessionIds.filter((id) => id !== sessionId);
    rollbackCurrentSessionPointsFromRecording();
    saveRecordingStateToStorage();
    return { success: true, canceled: true };
  }

  // 一時停止も通常終了と同じブラウザ版マッチャーを使う。
  // Valhallaを停止した現在、osmPreviewなしで /api/trace を呼ぶと500になるため、
  // 現在の区間だけをOSM Way上の連続経路として確定してから保存する。
  const effectivePreview = osmPreview || await buildBrowserOsmPreview(tracePoints, currentSessionSnappedPoints);
  if (!effectivePreview) {
    return { success: false, reason: "browser_route_not_confirmed" };
  }
  const persisted = await processAndDisplayTrace(sessionId, tracePoints, effectivePreview);
  if (!persisted) {
    return { success: false };
  }
  // αでは一時停止区間を確認前に公開しない。確認画面で全区間を確定する。
  if (typeof window === "undefined" || window.APP_CONFIG?.ENVIRONMENT !== "alpha") {
    await postSessionLifecycle("end", {
      sessionId,
      endedAt: new Date().toISOString(),
    });
  }
  return { success: true, ended: true };
}

// 座標・メモを含めない短時間記録診断。IndexedDBが止まっても収集できる別経路。
const RECORD_DIAGNOSTIC_KEY = "record_diagnostics.v1";
let recordDiagnosticSending = false;
function logRecordingDiagnostic(event, extra = {}) {
  try {
    const points = recordedRawPoints || [];
    const uniqueCount = new Set(points.map(p => `${p.lat},${p.lng}`)).size;
    const entry = {
      logId: `record_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      createdAt: new Date().toISOString(), category: "recording", event, level: "info",
      meta: { recordingSessionId: currentSessionId,
        durationMs: currentSessionStartedAt ? Math.max(0, Date.now() - Date.parse(currentSessionStartedAt)) : null,
        rawCount: points.length, uniqueCount, duplicateCount: points.length - uniqueCount,
        matchedCount: recordedSnappedPoints.length,
        networkWayCount: browserOsmMatcher && browserOsmMatcher.network ? browserOsmMatcher.network.length : 0,
        macDesktop: IS_MAC_DESKTOP_BROWSER, ...extra },
    };
    const pending = JSON.parse(localStorage.getItem(RECORD_DIAGNOSTIC_KEY) || "[]");
    localStorage.setItem(RECORD_DIAGNOSTIC_KEY, JSON.stringify([...pending, entry].slice(-40)));
    void flushRecordingDiagnostics();
  } catch (error) { console.warn("[RecordDiagnostic] unavailable", error); }
}
async function flushRecordingDiagnostics() {
  if (recordDiagnosticSending) return;
  recordDiagnosticSending = true;
  let timer;
  try {
    const pending = JSON.parse(localStorage.getItem(RECORD_DIAGNOSTIC_KEY) || "[]");
    if (!pending.length) return;
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(AppPath.toApi("/api/client-logs"), {
      method: "POST", credentials: "include", signal: controller.signal,
      headers: { ...Object.fromEntries(new Headers(window.AuthToken.buildAuthHeaders({}))), "Content-Type": "application/json" },
      body: JSON.stringify({ client: { userAgent: navigator.userAgent, platform: "web" }, logs: pending }),
    });
    if (!response.ok) return;
    const result = await response.json();
    const accepted = new Set([...(result.accepted || []), ...(result.duplicate || [])]);
    const latest = JSON.parse(localStorage.getItem(RECORD_DIAGNOSTIC_KEY) || "[]");
    localStorage.setItem(RECORD_DIAGNOSTIC_KEY, JSON.stringify(latest.filter(log => !accepted.has(log.logId))));
  } catch (_) { /* 再起動・オンライン復帰時に再送する。記録処理は止めない。 */ }
  finally { clearTimeout(timer); recordDiagnosticSending = false; }
}
window.addEventListener("online", () => void flushRecordingDiagnostics());
window.addEventListener("pageshow", () => void flushRecordingDiagnostics());

async function buildBrowserOsmPreview(tracePoints, matchedFallbackPoints = []) {
  if (!browserOsmMatcher || !Array.isArray(tracePoints) || !tracePoints.length) {
    return null;
  }

  // すでに端末へ保存した道路網で連続経路を確定できる場合は、確認画面を
  // 待たせない。道路網の鮮度確認は裏で続け、次回以降の判定へ反映する。
  const fallbackPoints = Array.isArray(matchedFallbackPoints)
    ? matchedFallbackPoints.filter((point) => point && Number.isFinite(point.lat) && Number.isFinite(point.lng))
    : [];
  const finalizeAvailableTrace = () =>
    browserOsmMatcher.finalize(tracePoints) ||
    (fallbackPoints.length >= 2 ? browserOsmMatcher.finalize(fallbackPoints) : null);
  const cachedRoute = finalizeAvailableTrace();
  if (cachedRoute) {
    browserOsmMatcher.ensureTraceCoverage(tracePoints, 450, { force: false })
      .catch((error) => console.warn("[BrowserMatcher] background trace refresh failed", error));
    return window.StepByOsmMatcher.buildOsmChangePreview(cachedRoute);
  }

  try {
    await Promise.race([
      browserOsmMatcher.ensureTraceCoverage(tracePoints, 450, { force: false }),
      new Promise((_, reject) => {
        window.setTimeout(() => reject(new Error("trace_coverage_timeout")), TRACE_PREVIEW_WAIT_MS);
      }),
    ]);
  } catch (error) {
    // 取得済みの道路網があれば、それを使って確定を続ける。
    console.warn("[BrowserMatcher] trace network refresh failed; cached network will be used", error);
    logRecordingDiagnostic("record_coverage_failed", { reason: String(error.message || error).slice(0, 120) });
  }
  const browserRoute = finalizeAvailableTrace();
  logRecordingDiagnostic("record_route_finalized", { routeConfirmed: Boolean(browserRoute), inputCount: tracePoints.length });
  return browserRoute ? window.StepByOsmMatcher.buildOsmChangePreview(browserRoute) : null;
}

async function processQueuedRecording(payload, context) {
  if (Number.isFinite(Number(payload.ownerUserId))) {
    if (!Number.isFinite(Number(currentUserId)) || Number(currentUserId) <= 0) {
      const error = new Error("record_owner_not_loaded");
      error.retryable = true;
      throw error;
    }
    if (Number(payload.ownerUserId) !== Number(currentUserId)) {
      const error = new Error("record_owner_changed");
      error.retryable = false;
      throw error;
    }
  }
  const completed = new Set(context.job.completedStages || []);
  const runStage = async (name, operation) => {
    if (completed.has(name)) return;
    try {
      await operation();
      completed.add(name);
      await context.checkpoint(name);
    } catch (error) {
      logRecordingDiagnostic("record_save_stage_failed", {
        failedStage: name, reason: String(error.code || error.message || "unknown").slice(0, 120),
        jobSessionId: payload.sessionId, traceSaved: completed.has("trace_saved"),
        sessionEnded: completed.has("session_ended"), tagsSaved: completed.has("tags_saved"),
      });
      throw error;
    }
  };
  await runStage("session_started", async () => {
    const response = await authFetch("/api/session/start", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: payload.sessionId, startedAt: payload.startedAt }),
    });
    if (!response.ok) await throwRecordingResponseError(response, `queued_session_start_failed:${response.status}`);
  });
  await runStage("trace_saved", async () => {
    if (!payload.osmPreview) throw new Error("matched_route_required");
    await requestBrowserTraceData(payload.osmPreview, payload.sessionId, payload.rawPoints);
  });
  const alpha = window.APP_CONFIG?.ENVIRONMENT === "alpha";
  const endSessions = () => runStage("session_ended", async () => {
    const sessionIds = alpha ? [...new Set([...(payload.sessionIds || []), payload.sessionId])] : [payload.sessionId];
    for (const sessionId of sessionIds) {
      const response = await authFetch("/api/session/end", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, endedAt: payload.endedAt,
          publicationLevel: alpha ? payload.publicationLevel : undefined,
          sharePeerId: alpha ? payload.sharePeerId : undefined }),
      });
      if (!response.ok) await throwRecordingResponseError(response, `queued_session_end_failed:${response.status}`);
      if(alpha&&payload.sharePeerId){
        const result=typeof response.json==="function"?await response.json().catch(()=>null):null;
        const outcome=result?.shared===true?"shared"
          :result?.shareError==="recipient_unavailable"||(result?.shared===false&&!result.shareError)
            ?"recipient_unavailable":"sharing_failed";
        const previous=context.job.shareOutcome;
        if(!previous||previous==="shared"||outcome==="sharing_failed")context.job.shareOutcome=outcome;
      }
    }
  });
  if (!alpha) await endSessions();
  if (payload.isPro) {
    await runStage("memo_saved", () => saveSessionMemo(payload.sessionIds, payload.memo || ""));
    await runStage("tags_saved", () => saveSessionTags(payload.sessionIds, payload.tagIds || []));
  } else {
    await runStage("tags_saved", async () => {
      const defaultTagId = await resolveDefaultTactileTagId();
      await saveSessionTags(payload.sessionIds, [defaultTagId]);
    });
  }
  if (alpha) await endSessions();
  // αは本番OSMに送信せず、公開候補の検証はα内のレコードに限定する。
  if (!alpha && payload.osmEligible && payload.osmPreview) {
    try {
      await runStage("osm_draft_saved", () => saveOsmSplitDraft(payload.osmPreview, payload.sessionId));
    } catch (error) {
      const safeSkipReasons = new Set([
        "non_walkway_way_not_eligible",
        "tactile_no_to_yes_required",
        "tactile_tag_already_present",
        "record_is_stepby_only",
      ]);
      if (!safeSkipReasons.has(String(error && (error.code || error.message)))) throw error;
      payload.osmPublicationSkipped = true;
      payload.osmPublicationSkipReason = String(error.code || error.message);
      completed.add("osm_draft_skipped_safely");
      await context.checkpoint("osm_draft_skipped_safely");
      return;
    }
    await runStage("osm_review_queued", async () => {});
  } else {
    await runStage("osm_draft_skipped_stepby_only", async () => {});
  }
}

function refreshVisibleMapDataAfterOsmChange() {
  loadAndShowAllRecords(map.getCenter());
  if (shouldShowOsmTactile()) {
    const loader = ensureOsmTileLoader();
    if (loader && isOsmTileCacheEnabled()) {
      loader.invalidateBounds(map.getBounds(), map.getCenter())
        .then(() => loadAndShowOsmTactileWays())
        .catch(() => loadAndShowOsmTactileWays());
    } else {
      loadAndShowOsmTactileWays(map.getCenter());
    }
  }
}

function recordingQueueMessage(event) {
  const stages = new Set(event.job && event.job.completedStages || []);
  const saved = stages.has("trace_saved") && stages.has("session_ended");
  if (event.type === "completed") return "記録しました。";
  if (saved && stages.has("tags_saved")) {
    return event.type === "blocked"
      ? "記録しました。公開の準備には確認が必要です。"
      : "記録しました。公開の準備はあとで自動的に続けます。";
  }
  if (saved) return "記録しました。追加情報の保存を完了できていません。";
  return event.type === "blocked"
    ? "保存を完了できませんでした。記録は端末に残っています。"
    : "記録は端末に保存されています。サーバーへの保存を再試行します。";
}

function showRecordShareOutcome(outcome) {
  if(outcome==="recipient_unavailable"){
    window.alert("選んだユーザーには共有できませんでした。共有先を変更してください。記録は保存されています。");
    return true;
  }
  if(outcome==="sharing_failed"){
    window.alert("共有処理がうまくいきませんでした。記録は保存されています。時間をおいて、詳細画面からもう一度共有してください。");
    return true;
  }
  return false;
}

function initRecordUploadQueue() {
  if (!window.StepByRecordQueue) return;
  recordUploadQueue = new window.StepByRecordQueue.RecordQueue({
    handler: processQueuedRecording,
    currentUserId: () => currentUserId,
    onChange(event) {
      if (event.type === "queued" || event.type === "sending") {
        showMapToast("記録を保存しています…", 2400);
      } else if (event.type === "completed") {
        if(!showRecordShareOutcome(event.job?.shareOutcome))showMapToast(recordingQueueMessage(event), 2800);
      } else if (event.type === "retry") {
        showMapToast(recordingQueueMessage(event), 4400);
      } else if (event.type === "blocked") {
        showMapToast(recordingQueueMessage(event), 4000);
      }
    },
  });
  window.addEventListener("online", () => void recordUploadQueue.flush());
  window.addEventListener("pageshow", () => void recordUploadQueue.flush());
  void recordUploadQueue.flush();
}

async function processQueuedOsmRevert(payload, context) {
  const completed = new Set(context.job.completedStages || []);
  if (!completed.has("osm_reverted")) {
    const response = await authFetch(`/api/osm/records/${encodeURIComponent(payload.recordId)}/revert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authorization: "owned_green_line_delete" }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = recordingResponseError(response, result, result.error || `osm_revert_failed:${response.status}`);
      error.retryable = response.status >= 500 || response.status === 408 || response.status === 429;
      throw error;
    }
    await context.checkpoint("osm_reverted");
  }
  if (!completed.has("osm_network_refreshed") && browserOsmMatcher && typeof browserOsmMatcher.refreshAfterOsmChange === "function") {
    await browserOsmMatcher.refreshAfterOsmChange([]);
    await context.checkpoint("osm_network_refreshed");
  }
}

function initOsmRevertQueue() {
  if (!window.StepByRecordQueue) return;
  osmRevertQueue = new window.StepByRecordQueue.RecordQueue({
    storage: window.StepByRecordQueue.createIndexedDbStorage("stepby-ui0-osm-revert-queue-v1", "jobs"),
    handler: processQueuedOsmRevert,
    onChange(event) {
      if (event.type === "queued" || event.type === "sending") {
        showMapToast("削除しています…", 2400);
      } else if (event.type === "completed") {
        showMapToast("削除しました。", 2800);
        refreshVisibleMapDataAfterOsmChange();
      } else if (event.type === "retry") {
        showMapToast("通信が不安定です。削除はあとで自動的に続けます。", 4400);
      } else if (event.type === "blocked") {
        showMapToast("削除できませんでした。もう一度お試しください。", 4000);
      }
    },
  });
  window.addEventListener("online", () => void osmRevertQueue.flush());
  window.addEventListener("pageshow", () => void osmRevertQueue.flush());
  void osmRevertQueue.flush();
}

async function handleRecordStopWithConfirmation() {
  const activeSessionId = currentSessionId;
  const allSessionIds = [...recordingSessionIds];
  if (activeSessionId && !allSessionIds.includes(activeSessionId)) {
    allSessionIds.push(activeSessionId);
  }

  // 停止直前に処理中だったMac/WebKitの遅延マッチ結果を短時間だけ待って回収する。
  if (IS_MAC_DESKTOP_BROWSER) {
    await Promise.race([
      browserMatchDrainPromise.catch(() => {}),
      new Promise((resolve) => window.setTimeout(resolve, 2500)),
    ]);
  }

  const allTracePoints = getAllRecordingTracePoints();
  logRecordingDiagnostic("record_stop_requested", { inputCount: allTracePoints.length });
  if (allTracePoints.length < 1) {
    logRecordingDiagnostic("record_insufficient_points");
    alert("記録されたポイントが少なすぎます（最低2点必要）");
    await cancelRecordingSessions(allSessionIds);
    if (tracePolyline) {
      map.removeLayer(tracePolyline);
      tracePolyline = null;
    }
    return;
  }

  // OSM取得と経路確定の開始時点で表示し、処理中の無反応状態をなくす。
  showTraceConfirmPreparing();

  // 軌跡の開始・途中・終了をすべて道路網で覆い、最新のOSM Wayで経路を確定する。
  const osmPreview = await buildBrowserOsmPreview(allTracePoints, recordedSnappedPoints);
  // 確認・保存にはOSM Way上へ確定した座標だけを使う。
  // 未確定時に生GPSを表示・保存経路として使うフォールバックは禁止する。
  if (!osmPreview) {
    closeTraceConfirmModal();
    throw new Error("matched_route_required");
  }
  const previewCoords = osmPreview.segments.flatMap((segment, index) =>
    segment.coordinates.slice(index > 0 ? 1 : 0).map(([lng, lat]) => [lat, lng]));
  if (!Array.isArray(previewCoords) || previewCoords.length < 2) {
    closeTraceConfirmModal();
    throw new Error("trace_preview_unavailable");
  }

  const decision = await openTraceConfirmModal(previewCoords, osmPreview);
  if (decision && decision.action === "ok") {
    if (!recordUploadQueue || !activeSessionId) {
      throw new Error("record_queue_unavailable");
    }
    const payload = {
      id: `record:${activeSessionId}`,
      sessionId: activeSessionId,
      sessionIds: allSessionIds,
      startedAt: currentSessionStartedAt || new Date().toISOString(),
      endedAt: new Date().toISOString(),
      rawPoints: previewCoords.map(([lat, lng]) => ({ lat, lng, accuracy: null })),
      ownerUserId: currentUserId,
      osmPreview,
      matchingPending: false,
      isPro: Boolean(isCurrentUserPro),
      memo: traceMemoInputEl ? traceMemoInputEl.value : "",
      tagIds: Array.from(selectedTraceTagIds),
      publicationLevel: decision.publicationLevel,
      sharePeerId: decision.sharePeerId,
      osmEligible: Boolean(decision.osmEligible) && osmPreview.stationary !== true,
    };
    try {
      await recordUploadQueue.enqueue(payload);
    } catch (error) {
      console.error("[RecordQueue] enqueue failed", error);
      throw error;
    }
    displayTraceLine(previewCoords);
    return;
  }

  if (decision && decision.action === "error") {
    throw decision.error || new Error("trace_confirm_unavailable");
  }

  await cancelRecordingSessions(allSessionIds);
  if (tracePolyline) {
    map.removeLayer(tracePolyline);
    tracePolyline = null;
  }
}

// 一般利用の現在地フィッティングはブラウザ版だけで完結する。
function browserMatchDistanceMeters(from, to) {
  if (window.StepByOsmMatcher && typeof window.StepByOsmMatcher.distanceMeters === "function") {
    return window.StepByOsmMatcher.distanceMeters(from, to);
  }
  const latScale = 111320;
  const meanLat = ((from.lat + to.lat) / 2) * Math.PI / 180;
  const dx = (to.lng - from.lng) * latScale * Math.cos(meanLat);
  const dy = (to.lat - from.lat) * latScale;
  return Math.sqrt(dx * dx + dy * dy);
}

async function runQueuedBrowserMatches() {
  if (browserMatchInFlight) return;
  browserMatchInFlight = true;
  try {
    while (queuedBrowserMatch) {
      const candidate = queuedBrowserMatch;
      queuedBrowserMatch = null;
      const { latitude, longitude, accuracy, fixSequence, recordingSessionId } = candidate;
      console.log(`[requestSnappedLocation] Browser fitting: lat=${latitude}, lng=${longitude}`);
      const browserStartedAt = performance.now();
      let browser = null;
      try {
        browser = browserOsmMatcher
          ? await browserOsmMatcher.match(latitude, longitude)
          : null;
      } catch (error) {
        console.error('[requestSnappedLocation] Browser fitting error:', error);
      }

      if (!latestLocation) continue;
      const movedMeters = browserMatchDistanceMeters(
        { lat: latitude, lng: longitude },
        { lat: latestLocation.lat, lng: latestLocation.lng },
      );
      const acceptableLagMeters = Math.min(
        60,
        Math.max(30, Number(accuracy) || 0, Number(latestLocation.accuracy) || 0),
      );
      const isLatestFix = latestLocation.fixSequence === fixSequence;
      if (!isLatestFix && movedMeters > acceptableLagMeters) {
        console.log(`[requestSnappedLocation] Ignored superseded match: moved=${movedMeters.toFixed(1)}m`);
        continue;
      }
      if (browser) {
        hasLiveMatchedFix = true;
        // 停止直前に開始した応答も、要求時の記録セッションへ確実に回収する。
        if (recordingSessionId && recordingSessionIds.includes(recordingSessionId)) {
          appendUniquePoint(recordedSnappedPoints, browser.lat, browser.lng);
          if (recordingSessionId === currentSessionId) {
            appendUniquePoint(currentSessionSnappedPoints, browser.lat, browser.lng);
          }
        }
        updateDisplay(latitude, longitude, browser.lat, browser.lng, false, false);
        lastSent = { latitude: browser.lat, longitude: browser.lng };
      } else if (!IS_MAC_DESKTOP_BROWSER &&
        (!hasLiveMatchedFix || Date.now() - latestSnappedAt >= FITTED_MARKER_STALE_MS)) {
        // 道路データの取得が止まっても、現在地表示まで古い位置へ固定しない。
        // 生座標表示は最終経路用の「マッチ済み点」へ混ぜない。
        updateDisplay(latitude, longitude, latitude, longitude, false, !IS_MAC_DESKTOP_BROWSER);
      }
      console.log(`[requestSnappedLocation] Browser fitting completed in ${Math.round(performance.now() - browserStartedAt)}ms`);
    }
  } finally {
    browserMatchInFlight = false;
    // finally直前に新しい位置が届いた場合も取りこぼさない。
    if (queuedBrowserMatch) void runQueuedBrowserMatches();
  }
}

function requestSnappedLocation(latitude, longitude, accuracy = null, fixSequence = null) {
  // 起動時キャッシュを再フィッティングして「現在位置」と確定しない。
  // OSからライブGPSを1回以上受け取ってから処理を始める。
  if (!hasLiveGpsFix) return;
  if (!currentUserId) return;
  queuedBrowserMatch = {
    latitude,
    longitude,
    accuracy,
    fixSequence: Number.isFinite(fixSequence) ? fixSequence : latestLocation.fixSequence,
    recordingSessionId: isRecordingActive() ? currentSessionId : null,
  };
  if (!browserMatchInFlight) {
    browserMatchDrainPromise = runQueuedBrowserMatches();
  }
  return browserMatchDrainPromise;
}

function handleNewLocation(latitude, longitude, accuracy = null) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

  // 生GPSは追従・記録・フィッティングに利用するが、地図上には直接表示しない。
  // 利用者へ表示する現在地は、道路上へフィッティングした赤いピンへ統一する。
  latestGpsFixSequence += 1;
  lastLiveGpsReceivedAt = Date.now();
  latestLocation = {
    lat: latitude,
    lng: longitude,
    accuracy: Number.isFinite(accuracy) ? accuracy : null,
    fixSequence: latestGpsFixSequence,
    receivedAt: lastLiveGpsReceivedAt,
  };
  if (!osmTileViewportReady) {
    // 保存済み表示位置がない初回だけ、既定の東京ではなく実際の現在地を取得基準にする。
    map.setView([latitude, longitude], map.getZoom(), { animate: false });
    osmTileViewportReady = true;
  }
  saveLastKnownLocation(latitude, longitude);
  updateTimestamp();
  if (rawCoordsEl) rawCoordsEl.textContent = `Raw: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
  if (!hasLiveGpsFix) {
    // 起動時キャッシュを「現在のフィッティング結果」として扱わない。
    hasLiveGpsFix = true;
    latestSnappedLocation = null;
  }
  // 最初のライブ・フィッティングが得られるまでは、新しいGPSをそのまま表示する。
  // 認証やOSM読込みが遅れていても、前回起動時の位置へ取り残さない。
  if (!IS_MAC_DESKTOP_BROWSER && !hasLiveMatchedFix) {
    updateCurrentLocationMarker(latitude, longitude);
    if (coordsEl) coordsEl.textContent = `Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}`;
    if (isCenterCurrentEnabled()) {
      suppressAutoCenterAfterReturn = false;
      map.setView([latitude, longitude], map.getZoom(), { animate: false });
    }
  }
  if (!IS_MAC_DESKTOP_BROWSER && hasLiveMatchedFix &&
    isCenterCurrentEnabled()
    && !suppressAutoCenterAfterReturn
    && (!latestSnappedAt || Date.now() - latestSnappedAt > Math.max(MIN_REQUEST_INTERVAL_MS * 3, 6000))
  ) {
    // フィッティングが一時停止しても、追従表示だけは古い位置に取り残さない。
    map.setView([latitude, longitude], map.getZoom(), { animate: false });
  }
  if (!IS_MAC_DESKTOP_BROWSER && hasLiveMatchedFix &&
    (!latestSnappedAt || Date.now() - latestSnappedAt >= FITTED_MARKER_STALE_MS)) {
    // フィッティング応答が長時間止まった場合だけ、生GPSを赤いピンの一時位置として使う。
    // 黄緑の生座標点は復活させない。
    updateCurrentLocationMarker(latitude, longitude);
    if (coordsEl) coordsEl.textContent = `Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}`;
  }
  // 位置情報を受けた直後にマッチを開始し、2秒間隔のポーリング待ちをなくす。
  if (IS_MAC_DESKTOP_BROWSER) {
    void requestSnappedLocation(latitude, longitude, accuracy, latestGpsFixSequence);
  }
  if (browserOsmMatcher && Date.now() - lastNetworkPrefetchAt >= 5000) {
    lastNetworkPrefetchAt = Date.now();
    browserOsmMatcher.prefetchForLocation(latitude, longitude).catch((error) => {
      console.warn("[BrowserMatcher] moving network prefetch deferred:", error && error.message ? error.message : error);
    });
  }
  const currentPoint = { lat: latitude, lng: longitude };
  const movedFromMapDataCenter = !lastMapDataDownloadCenter || (
    window.StepByOsmMatcher &&
    window.StepByOsmMatcher.distanceMeters(lastMapDataDownloadCenter, currentPoint) >= MAP_DATA_REFRESH_DISTANCE_METERS
  );
  if (movedFromMapDataCenter) {
    lastMapDataDownloadCenter = currentPoint;
    if (shouldShowAppTactile()) loadAndShowAllRecords(currentPoint);
  }
  // OSM点字ブロック表示の取得範囲はGPSではなく、現在表示中の地図範囲から決める。
  // 現在地中央がONならmap.setView後のmoveendが必要区画を更新する。
}

function pollAndSendLocation() {
  if (!latestLocation) return;

  const { lat, lng, accuracy, fixSequence } = latestLocation;

  // 記録アクティブ時はrawデータをメモリへ保存（全体 + 現在セッション）
  if (isRecordingActive()) {
    recordedRawPoints.push({ lat, lng, accuracy });
    currentSessionRawPoints.push({ lat, lng, accuracy });
    // 直後に別画面へ移動しても、それまでの点列と区間境界を失わないよう逐次保存する。
    saveRecordingStateToStorage();
    console.log(`[Record] Saved raw point: total=${recordedRawPoints.length}, current=${currentSessionRawPoints.length}`);
  }

  // サーバーへ送信（読み取り）
  requestSnappedLocation(lat, lng, accuracy, fixSequence);
}

function updateTimestamp() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const currentStamp = `${hh}:${mm}:${ss}`;
  const hasChanged = lastGpsUpdateStamp !== currentStamp;
  lastGpsUpdateStamp = currentStamp;
  if (lastUpdatedEl) {
    lastUpdatedEl.textContent = `Last update: ${currentStamp}`;
  }
  if (hasChanged && gpsIndicatorEl) {
    gpsIndicatorEl.classList.add("is-blinking");
    if (gpsBlinkTimer !== null) {
      clearTimeout(gpsBlinkTimer);
    }
    gpsBlinkTimer = setTimeout(() => {
      gpsIndicatorEl.classList.remove("is-blinking");
      gpsBlinkTimer = null;
    }, GPS_BLINK_DURATION_MS);
  }
}

function isCenterCurrentEnabled() {
  // DOM上の現在値を都度参照して、内部状態とのズレを防ぐ
  return toggleCenterCurrentBtn ? toggleCenterCurrentBtn.checked : true;
}

function recenterToLatestLocation() {
  if (!isCenterCurrentEnabled() || suppressAutoCenterAfterReturn) {
    return;
  }
  const currentZoom = map.getZoom();
  if (latestSnappedLocation && latestSnappedAt && Date.now() - latestSnappedAt < FITTED_MARKER_STALE_MS) {
    map.setView([latestSnappedLocation.lat, latestSnappedLocation.lng], currentZoom, { animate: false });
    return;
  }
  if (latestLocation && Number.isFinite(latestLocation.lat) && Number.isFinite(latestLocation.lng)) {
    map.setView([latestLocation.lat, latestLocation.lng], currentZoom, { animate: false });
    return;
  }
  if (marker) {
    const pos = marker.getLatLng();
    if (pos && Number.isFinite(pos.lat) && Number.isFinite(pos.lng)) {
      map.setView([pos.lat, pos.lng], currentZoom, { animate: false });
      return;
    }
  }
}

function updateDisplay(rawLat, rawLng, snappedLat, snappedLng, skipMarker = false, actualMatched = true) {
  console.log(`[updateDisplay] Updating display: raw=(${rawLat}, ${rawLng}), snapped=(${snappedLat}, ${snappedLng})`);
  
  // 座標の妥当性チェック
  if (!Number.isFinite(snappedLat) || !Number.isFinite(snappedLng)) {
    console.error('[updateDisplay] Invalid snapped coordinates:', snappedLat, snappedLng);
    return;
  }
  
  // 地図の再描画に合わせて時刻を更新
  updateTimestamp();

  if (coordsEl) {
    coordsEl.textContent = `Lat: ${snappedLat.toFixed(6)}, Lng: ${snappedLng.toFixed(6)}`;
  }
  if (rawCoordsEl) {
    rawCoordsEl.textContent = `Raw: ${rawLat.toFixed(6)}, ${rawLng.toFixed(6)}`;
  }
  latestSnappedLocation = { lat: snappedLat, lng: snappedLng };
  latestSnappedAt = Date.now();
  if (isRecordingActive() && actualMatched) {
    appendUniquePoint(recordedSnappedPoints, snappedLat, snappedLng);
    appendUniquePoint(currentSessionSnappedPoints, snappedLat, snappedLng);
    console.log(
      `[Record] Saved snapped point: total=${recordedSnappedPoints.length}, current=${currentSessionSnappedPoints.length}`
    );
  }

  // 「現在地の中央表示」がONのときのみ地図の表示位置を更新
  if (isCenterCurrentEnabled() && !suppressAutoCenterAfterReturn) {
    const currentZoom = map.getZoom();
    console.log(`[updateDisplay] Moving map to (${snappedLat}, ${snappedLng}) with zoom ${currentZoom}`);
    map.setView([snappedLat, snappedLng], currentZoom, { animate: false });
  }

  if (skipMarker) return;
  
  updateCurrentLocationMarker(snappedLat, snappedLng);

  // 記録中のみ軌跡のドットを表示する。記録していないときは現在地の黒い点を出さず、
  // 残っている古い軌跡があれば消去する。
  if (isRecordingActive()) {
    const dot = L.circleMarker([snappedLat, snappedLng], {
      radius: 3,
      color: "#9acd32",
      fillColor: "#9acd32",
      fillOpacity: 0.7,
      weight: 0,
    }).addTo(map);
    trail.push(dot);
    if (trail.length > MAX_TRAIL) {
      map.removeLayer(trail.shift());
    }
  } else if (trail.length > 0) {
    while (trail.length > 0) {
      const old = trail.shift();
      if (old) {
        map.removeLayer(old);
      }
    }
  }
  
  console.log('[updateDisplay] Display update complete');
}

// αの読み取りだけ、接続復旧時の短い失敗から一度だけ自動回復する。
async function fetchStepByMapLayer(path, isCurrent) {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return authFetch(path);
  let response;
  try {
    response = await authFetch(path, {cache:"no-store"});
    if (![502, 503, 504].includes(response.status) || response.headers.get("Retry-After")) return response;
  } catch (error) {
    if (!window.AuthToken?.isTemporaryError?.(error) || !isCurrent()) throw error;
  }
  if (!isCurrent()) return response;
  await new Promise(resolve => setTimeout(resolve, 800));
  return isCurrent() ? authFetch(path, {cache:"no-store"}) : response;
}

// session_pathsを取得して表示
// 地図上に重ねる各種データレイヤーの取得と再描画を担当する。
function loadAndShowAllRecords(centerOverride = null) {
  refreshMapDisplaySettings();
  const requestSeq = ++recordsLoadRequestSeq;
  setRecordsLoadingVisible(true);
  console.log("[loadAndShowAllRecords] Fetching all session paths...");
  const center = centerOverride || map.getCenter();
  const params = new URLSearchParams({
    centerLat: center.lat.toString(),
    centerLng: center.lng.toString(),
    radiusKm: String(OSM_DISPLAY_RADIUS_KM),
  });
  if (shouldShowOnlyMyTactile()) {
    params.set("mine", "1");
  }
  const visibility = alphaMapVisibility();
  if (visibility) params.set("visibility", visibility);
  fetchStepByMapLayer(`/api/records?${params.toString()}`, () => requestSeq === recordsLoadRequestSeq && shouldShowAppTactile())
    .then((res) => {
      if (!res) return null;
      if (!res.ok) {
        throw new Error(`records fetch failed: ${res.status}`);
      }
      return res.json();
    })
    .then((data) => {
      if (requestSeq !== recordsLoadRequestSeq || !shouldShowAppTactile() || visibility !== alphaMapVisibility()) {
        return;
      }
      console.log(`[loadAndShowAllRecords] Loaded ${data.count} paths`);
      if (data && data.success && Array.isArray(data.paths)) {
        const visiblePaths = getVisibleTactilePaths(data.paths);
        cachedVisibleSessionPaths = cloneSerializable(visiblePaths) || [];
        saveMapReturnCache();
        showAllSessionPathsOnMap(visiblePaths, { preFiltered: true, publicOverlay:data.publicOverlay });
      }
    })
    .catch((err) => {
      if (requestSeq !== recordsLoadRequestSeq) {
        return;
      }
      console.error("[loadAndShowAllRecords] Error:", err);
      if (window.APP_CONFIG?.ENVIRONMENT === "alpha") {
        showMapToast("道情報を取得できませんでした。地図情報表示を入れ直すと再取得します。", 4500);
      } else alert("道情報の取得に失敗しました。");
    })
    .finally(() => {
      if (requestSeq === recordsLoadRequestSeq) {
        setRecordsLoadingVisible(false);
      }
    });
}

// session_pathsの全軌跡を地図上に表示
function showAllSessionPathsOnMap(paths, { preFiltered = false, publicOverlay } = {}) {
  clearAllRecordsFromMap();
  hideTactileSessionCard();
  const visiblePaths = preFiltered ? paths : getVisibleTactilePaths(paths);
  const alphaOverlay = window.APP_CONFIG?.ENVIRONMENT === "alpha" ? publicOverlay : null;
  const covered = new Set(alphaOverlay?.coveredSessionIds || []);
  if ([...covered].every(id => visiblePaths.some(path => path.session_id === id))) {
    for (const line of alphaOverlay?.lines || []) {
      allRecordsMarkers.push(L.polyline(line.map(([lng,lat]) => [lat,lng]),
        {color:"#00b050",weight:4,opacity:0.85,interactive:false}).addTo(map));
    }
  } else covered.clear();

  console.log(`[showAllSessionPathsOnMap] Showing ${visiblePaths.length}/${paths.length} paths`);

  visiblePaths.forEach((path) => {
    let geom;
    try {
      geom = typeof path.geom_geojson === "string"
        ? JSON.parse(path.geom_geojson)
        : path.geom_geojson;
    } catch (err) {
      console.warn("[showAllSessionPathsOnMap] invalid geom_geojson:", err);
      return;
    }
    if (!geom || geom.type !== "LineString" || !Array.isArray(geom.coordinates)) {
      return;
    }

    const coordinates = geom.coordinates
      .map(([lng, lat]) => [lat, lng])
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
    if (coordinates.length < 2) {
      return;
    }

    const recordColor = path.record_class === "pro_private" ? "#d92d20" : "#00b050";
    const polyline = createRecordedPathLayer(coordinates, {
      color: recordColor,
      weight: 4,
      opacity: covered.has(path.session_id) ? 0 : 0.85,
      interactive: false,
    }).addTo(map);
    polyline.options.stepByBaseColor = recordColor;
    polyline.options.stepByBaseOpacity = covered.has(path.session_id) ? 0 : 0.85;
    // OSM送信済みの記録はOSM表示レイヤーだけでクリックを受け、保存経路との
    // 二重判定（わずかな位置差）を避ける。
    const osmManaged = path.osm_status === "merged" || path.osm_status === "revert_draft";
    const hitPolyline = osmManaged ? null : createRecordedPathLayer(coordinates, {
      color: recordColor,
      // 従来の透明な12px判定に対して4倍。見た目は4pxのままにする。
      weight: 48,
      opacity: 0,
      bubblingMouseEvents: false,
    }).addTo(map);
    const sessionId = typeof path.session_id === "string" ? path.session_id : "";
    if(sessionId&&osmManaged&&!covered.has(sessionId)){
      polyline.stepByTapRecord={kind:"path",id:sessionId,coords:coordinates,label:path.tags?.join?.("・"),
        readOnly:true,open:latlng=>openMapPathDetails(sessionId,latlng,{osmPublished:true,readOnly:true})};
    }
    if (sessionId && hitPolyline) {
      const openOriginal = latlng => {
        setActiveTactileSessionPolyline(polyline);
        openMapPathDetails(sessionId,latlng,{ownerUserId:Number(path?.user_id)});
      };
      hitPolyline.stepByTapRecord={kind:"path",id:sessionId,coords:coordinates,open:openOriginal,label:path.tags?.join?.("・")};
      hitPolyline.on("click", (event) => {
        L.DomEvent.stop(event);
        if(openAlphaMapTap(event,{kind:"path",id:sessionId}))return;
        openOriginal(event.latlng);
      });
    }
    allRecordsMarkers.push(polyline);
    if (hitPolyline) allRecordsMarkers.push(hitPolyline);
  });

  console.log(`[showAllSessionPathsOnMap] Displayed ${allRecordsMarkers.length} polylines`);
}

// 全レコードを地図から削除
function clearAllRecordsFromMap() {
  console.log(`[clearAllRecordsFromMap] Removing ${allRecordsMarkers.length} displayed paths`);
  activeTactileSessionPolyline = null;
  allRecordsMarkers.forEach((marker) => {
    map.removeLayer(marker);
  });
  allRecordsMarkers = [];
}

// アプリ点字ブロック取得中に中央ローディングを表示する。
function setRecordsLoadingVisible(visible) {
  if (!recordsLoadingOverlayEl) {
    return;
  }
  if (visible) {
    recordsLoadingOverlayEl.classList.remove("hidden");
    return;
  }
  recordsLoadingOverlayEl.classList.add("hidden");
}

function loadAndShowOsmTactileWaysLegacy(centerOverride = null, retry = 0) {
  // トグルONの最新リクエストだけを有効にするための採番。
  const requestSeq = ++osmTactileLoadRequestSeq;
  if (osmTactileLoadAbortController) osmTactileLoadAbortController.abort();
  osmTactileLoadAbortController = new AbortController();
  const requestSignal = osmTactileLoadAbortController.signal;
  const alpha = window.APP_CONFIG?.ENVIRONMENT === "alpha";
  // OSM表示は補助情報なので、地図全面をローディング表示で塞がない。
  setOsmLoadingVisible(false);
  console.log("[loadAndShowOsmTactileWays] Fetching tactile ways from OSM...");
  const center = centerOverride || map.getCenter();
  const accumulated = new Map();
  const featureKey = (feature) => {
    const properties = feature && feature.properties || {};
    const osmId = properties.osm_way_id || properties.osm_node_id || properties.osm_id;
    return osmId ? `${properties.osm_type || feature.geometry?.type}:${osmId}` : JSON.stringify(feature.geometry);
  };
  // 同じ地域を再表示したときは、公開OSM情報の直前の取得結果を即座に描画する。
  // 表示後は必ずネットワーク更新を続けるため、古い内容へ固定されることはない。
  const storedCache = loadOsmDisplayCache(center);
  if (storedCache.length > 0) {
    storedCache.forEach((feature) => accumulated.set(featureKey(feature), feature));
    cachedOsmFeatures = cloneSerializable(storedCache) || [];
    showOsmTactileWaysOnMap(cachedOsmFeatures);
  }
  const runProgressiveLoad = async () => {
    let completedStage = false;
    const loadStage = async (radiusKm) => {
      if (requestSignal.aborted) return;
      try {
        const data = await fetchOsmTactileDisplay(center.lat, center.lng, radiusKm, { signal: requestSignal });
        if (requestSeq !== osmTactileLoadRequestSeq || !shouldShowOsmTactile()) return;
        if (!data || !Array.isArray(data.features)) throw new Error("invalid osm tactile payload");
        if (alpha && data.osmUpstreamUnavailable) {
          // 部分結果は見せるが、正常な空結果や完全な最新結果として確定しない。
          [...cachedOsmFeatures, ...data.features].forEach(feature => accumulated.set(featureKey(feature), feature));
          cachedOsmFeatures = Array.from(accumulated.values());
          showOsmTactileWaysOnMap(cachedOsmFeatures);
          return;
        }
        if (data.osmUpstreamUnavailable && cachedOsmFeatures.length > 0) {
          cachedOsmFeatures.forEach((feature) => accumulated.set(featureKey(feature), feature));
          completedStage = true;
          showOsmTactileWaysOnMap(Array.from(accumulated.values()));
          return;
        }
        // 10km応答は表示範囲全体の最新スナップショットなので、古い永続キャッシュを
        // 置き換える。削除済み地物がキャッシュ更新のたびに残り続けるのを防ぐ。
        if (radiusKm === OSM_DISPLAY_RADIUS_KM) accumulated.clear();
        data.features.forEach((feature) => accumulated.set(featureKey(feature), feature));
        completedStage = true;
        cachedOsmFeatures = cloneSerializable(Array.from(accumulated.values())) || [];
        saveOsmDisplayCache(center, cachedOsmFeatures);
        saveMapReturnCache();
        showOsmTactileWaysOnMap(cachedOsmFeatures);
        console.log(`[loadAndShowOsmTactileWays] radius=${radiusKm}km, total=${cachedOsmFeatures.length}`);
        // 描画を先にブラウザへ返してから、次の広域検索へ進む。
        await new Promise((resolve) => setTimeout(resolve, 0));
      } catch (error) {
        if (requestSignal.aborted) return;
        console.warn(`[loadAndShowOsmTactileWays] radius=${radiusKm}km failed`, error);
        // 一方が失敗しても、別範囲または保存済み表示を利用する。
      }
    };
    // 公開Overpassへ同じ地域の検索を重ねて送らない。中心1kmを先に描画し、
    // 広域10kmはその直後にバックグラウンド更新する。
    for (const radiusKm of OSM_DISPLAY_PROGRESSIVE_RADII_KM) {
      await loadStage(radiusKm);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!completedStage && (alpha || storedCache.length === 0)) throw new Error("all_progressive_osm_tactile_reads_failed");
  };
  runProgressiveLoad()
    .catch((err) => {
      if (requestSeq !== osmTactileLoadRequestSeq || requestSignal.aborted) return;
      console.error("[loadAndShowOsmTactileWays] Error:", err);
      if (cachedOsmFeatures.length > 0) {
        showOsmTactileWaysOnMap(cachedOsmFeatures);
        if (!alpha) showMapToast("最新のOSM情報を取得できないため、直前の表示を使用しています。", 4200);
      } else if (!alpha) {
        showMapToast("OSM情報を一時的に取得できません。しばらくして自動的に再取得します。", 4200);
      }
      if (alpha && retry < 2) {
        setTimeout(() => {
          if (requestSeq === osmTactileLoadRequestSeq && shouldShowOsmTactile()) {
            loadAndShowOsmTactileWaysLegacy(center, retry + 1);
          }
        }, retry === 0 ? 3000 : 8000);
      } else if (alpha && !cachedOsmFeatures.length) {
        showMapToast("OSM点字ブロックを取得できませんでした。地図情報表示を入れ直すと再試行します。", 4200);
      }
    })
    .finally(() => {
      if (requestSeq === osmTactileLoadRequestSeq) {
        setOsmLoadingVisible(false);
        osmTactileLoadAbortController = null;
      }
    });
}

function loadOsmDisplayCache(center) {
  try {
    const parsed = JSON.parse(localStorage.getItem(OSM_DISPLAY_CACHE_KEY) || "null");
    if (!parsed || !Array.isArray(parsed.features) || !Number.isFinite(Number(parsed.savedAt))) return [];
    if (Date.now() - Number(parsed.savedAt) > OSM_DISPLAY_CACHE_MAX_AGE_MS) return [];
    if (!parsed.center || !window.StepByOsmMatcher) return [];
    const distance = window.StepByOsmMatcher.distanceMeters(parsed.center, center);
    return Number.isFinite(distance) && distance <= OSM_DISPLAY_CACHE_MAX_CENTER_DISTANCE_METERS
      ? cloneSerializable(parsed.features) || []
      : [];
  } catch (_) {
    return [];
  }
}

function saveOsmDisplayCache(center, features) {
  try {
    localStorage.setItem(OSM_DISPLAY_CACHE_KEY, JSON.stringify({
      savedAt: Date.now(),
      center: { lat: Number(center.lat), lng: Number(center.lng) },
      features,
    }));
  } catch (_) {
    // 容量制限やプライベートブラウズでは永続キャッシュなしで継続する。
  }
}

function overpassTactileFeature(element) {
  const tags = element && element.tags && typeof element.tags === "object" ? element.tags : {};
  const stepbyRecorded = Object.entries(tags).some(([key, value]) => /stepby/i.test(`${key}:${value}`));
  const properties = {
    osm_type: element.type,
    matched_tag_key: "tactile_paving",
    matched_tag_value: tags.tactile_paving || "",
    osm_changeset_id: element.changeset == null ? null : Number(element.changeset),
    stepby_recorded: stepbyRecorded,
  };
  if (element.type === "way" && Array.isArray(element.geometry)) {
    const coordinates = element.geometry.map((point) => [Number(point.lon), Number(point.lat)])
      .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));
    return coordinates.length >= 2 ? { type: "Feature", properties: { ...properties, osm_way_id: element.id }, geometry: { type: "LineString", coordinates } } : null;
  }
  if (element.type === "node" && Number.isFinite(Number(element.lat)) && Number.isFinite(Number(element.lon))) {
    return { type: "Feature", properties: { ...properties, osm_node_id: element.id }, geometry: { type: "Point", coordinates: [Number(element.lon), Number(element.lat)] } };
  }
  return null;
}

async function fetchOsmTactileDisplay(centerLat, centerLng, radiusKm, { signal = null } = {}) {
  const radiusMeters = radiusKm * 1000;
  const latDelta = radiusMeters / 111320;
  const lngDelta = radiusMeters / (111320 * Math.max(0.2, Math.cos(centerLat * Math.PI / 180)));
  const bbox = [centerLat - latDelta, centerLng - lngDelta, centerLat + latDelta, centerLng + lngDelta]
    .map((value) => value.toFixed(7)).join(",");
  // bboxで検索範囲を限定し、ID順ソートより高速なquadtile順で必要な形状だけ返す。
  const query = `[out:json][timeout:10][bbox:${bbox}];(way["tactile_paving"~"^(yes|both|contrasted)$"];node["tactile_paving"~"^(yes|both|contrasted)$"];);out geom qt;`;
  // 通常はStepBy APIのキャッシュと順次フォールバックを使う。API自体へ接続
  // できない場合だけ、端末から読取専用ミラーを1台ずつ試す。
  const hosts = [
    "https://armd-01.sakura.ne.jp/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ];
  const params = new URLSearchParams({ centerLat: String(centerLat), centerLng: String(centerLng), radiusKm: String(radiusKm) });
  const apiAttempt = (async () => {
      // StepBy API側の最大待機時間に合わせ、接続不能時も約30秒で読取専用fallbackへ移る。
      const apiResponse = await fetchWithTimeout(authFetch, `/api/osm-tactile-ways?${params}`, {}, 32000, signal);
      if (!apiResponse.ok) throw new Error(`api_status_${apiResponse.status}`);
      return apiResponse.json();
    })();
  let degradedApiResult = null;
  try {
    // StepBy記録ID・投稿者・本人だけの削除権限を付与できるサーバー応答を優先する。
    const apiResult = await apiAttempt;
    if (apiResult && Array.isArray(apiResult.features) && !apiResult.osmUpstreamUnavailable) return apiResult;
    if (apiResult && Array.isArray(apiResult.features)) degradedApiResult = apiResult;
  } catch (error) {
    console.warn("[OSM tactile display] StepBy API unavailable; using read-only Overpass fallback", error && error.message);
  }
  // αの配信ポリシーは外部への直接リクエストを許可しない。失敗を正しく
  // 呼び出し元へ返し、同一オリジンのAPIを再試行する。
  if (window.APP_CONFIG?.ENVIRONMENT === "alpha") {
    if (degradedApiResult?.features?.length) return degradedApiResult;
    throw new Error("alpha_osm_read_unavailable");
  }
  const fetchBrowserFallback = async (endpoint) => {
      const response = await fetchWithTimeout(fetch, endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: `data=${encodeURIComponent(query)}`,
      }, 12000, signal);
      if (!response.ok) throw new Error(`overpass_status_${response.status}`);
      const payload = await response.json();
      const features = (Array.isArray(payload.elements) ? payload.elements : [])
        .map(overpassTactileFeature).filter(Boolean);
      return { success: true, features, count: features.length, source: "browser_overpass" };
    };
  try {
    let emptySuccess = null;
    for (const endpoint of hosts) {
      try {
        const result = await fetchBrowserFallback(endpoint);
        if (result.features.length > 0) return result;
        emptySuccess = emptySuccess || result;
      } catch (error) {
        console.warn("[OSM tactile display] browser fallback failed", endpoint, error && error.message);
      }
    }
    if (emptySuccess) return emptySuccess;
    if (degradedApiResult) return degradedApiResult;
    throw new Error("all_osm_tactile_reads_failed");
  } catch (error) {
    console.warn("[OSM tactile display] all read endpoints failed", error && error.message);
    throw new Error("all_overpass_hosts_failed");
  }
}

function isOsmTileCacheEnabled() {
  if (!window.StepByOsmTileCache || osmTileApiUnavailable) return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("legacy_osm_tiles") === "1") return false;
    return localStorage.getItem("stepby.osmTileCache.disabled.v1") !== "1";
  } catch (_) {
    return true;
  }
}

function rememberOsmTileUserMetadata(features) {
  if (osmTileUserMetadata) osmTileUserMetadata.capture(currentUserId, features);
}

function mergeOsmTileUserMetadata(features) {
  return osmTileUserMetadata ? osmTileUserMetadata.merge(currentUserId, features) : features;
}

function osmTileApiError(message, { cause = null, unsupported = false, retryAfterMs = 5000 } = {}) {
  const error = new Error(message || "osm_tile_api_unavailable");
  error.code = unsupported ? "osm_tile_api_unavailable" : "osm_tile_api_retryable";
  error.retryable = !unsupported;
  error.retryAfterMs = retryAfterMs;
  if (cause) error.cause = cause;
  return error;
}

function osmTileRetryAfterMs(response, payload = null) {
  const payloadMs = Number(payload && (payload.retryAfterMs || payload.retry_after_ms));
  if (Number.isFinite(payloadMs) && payloadMs > 0) return payloadMs;
  const headerSeconds = Number(response && response.headers && response.headers.get("Retry-After"));
  return Number.isFinite(headerSeconds) && headerSeconds > 0 ? headerSeconds * 1000 : 5000;
}

async function fetchOsmTactileTile(tile, signal) {
  const params = new URLSearchParams({ tiles: tile.tileId });
  let response;
  try {
    response = await fetchWithTimeout(authFetch, `/api/osm-tactile-tiles?${params}`, {}, 30000, signal);
  } catch (error) {
    if (signal && signal.aborted) throw error;
    throw osmTileApiError("osm_tile_api_network_error", { cause: error });
  }
  if (response.status === 404 || response.status === 501) {
    throw osmTileApiError(`osm_tile_status_${response.status}`, { unsupported: true });
  }
  if (response.status >= 500) {
    throw osmTileApiError(`osm_tile_status_${response.status}`, { retryAfterMs: osmTileRetryAfterMs(response) });
  }
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw osmTileApiError("invalid_osm_tile_json", { cause: error });
  }
  if (!response.ok) {
    const error = osmTileApiError(payload.error || `osm_tile_status_${response.status}`, { retryAfterMs: osmTileRetryAfterMs(response, payload) });
    error.retryable = response.status === 408 || response.status === 429;
    throw error;
  }
  if (payload && payload.allFailed === true) {
    throw osmTileApiError("osm_tile_all_failed", { retryAfterMs: osmTileRetryAfterMs(response, payload) });
  }
  const tilePayload = Array.isArray(payload.tiles)
    ? payload.tiles.find((candidate) => candidate && candidate.tileId === tile.tileId) || payload.tiles[0]
    : payload.tile || payload;
  if (!tilePayload) {
    throw osmTileApiError("invalid_osm_tile_payload");
  }
  const rawStatus = String(tilePayload.status || payload.status || "").toLowerCase();
  if (rawStatus === "pending") {
    return {
      tileId: tile.tileId,
      status: "pending",
      features: [],
      retryAfterMs: osmTileRetryAfterMs(response, tilePayload),
    };
  }
  if (rawStatus === "error" || rawStatus === "failed") {
    throw osmTileApiError(tilePayload.error || "osm_tile_payload_error", {
      retryAfterMs: osmTileRetryAfterMs(response, tilePayload),
    });
  }
  if (!Array.isArray(tilePayload.features)) throw osmTileApiError("invalid_osm_tile_payload");
  const fetchedAtValue = tilePayload.fetchedAt;
  const fetchedAt = Number.isFinite(Number(fetchedAtValue))
    ? Number(fetchedAtValue)
    : Date.parse(fetchedAtValue || "");
  rememberOsmTileUserMetadata(tilePayload.features);
  return {
    tileId: tile.tileId,
    features: tilePayload.features.map((feature) => window.StepByOsmTileCache.publicFeatureForCache(feature)),
    fetchedAt: Number.isFinite(fetchedAt) ? fetchedAt : Date.now(),
    // APIのsuccessは取得成功を表す。端末キャッシュでは内容の有無をready/emptyで管理する。
    status: tilePayload.features.length ? "ready" : "empty",
  };
}

function ensureOsmTileLoader() {
  if (osmTileLoader || !window.StepByOsmTileCache) return osmTileLoader;
  osmTileLoader = new window.StepByOsmTileCache.TileLoader({
    fetchTile: fetchOsmTactileTile,
    isEnabled: () => shouldShowOsmTactile() && isOsmTileCacheEnabled(),
    onFeatures(features, state) {
      cachedOsmFeatures = cloneSerializable(mergeOsmTileUserMetadata(features)) || [];
      saveMapReturnCache();
      showOsmTactileWaysOnMap(cachedOsmFeatures);
      if (state && state.source === "network") {
        // 新区画キャッシュへ移行後は、範囲が曖昧な旧localStorageキャッシュを破棄する。
        try { localStorage.removeItem(OSM_DISPLAY_CACHE_KEY); } catch (_) {}
      }
    },
    onError(error) {
      if (error && (error.code === "osm_tile_api_unavailable" || error.message === "osm_tile_api_unavailable")) {
        osmTileApiUnavailable = true;
        if (!osmTileLegacyFallbackStarted) {
          osmTileLegacyFallbackStarted = true;
          loadAndShowOsmTactileWaysLegacy(map.getCenter());
        }
      }
    },
  });
  return osmTileLoader;
}

function loadAndShowOsmTactileWays(centerOverride = null) {
  if (!osmTileViewportReady) return;
  if (!isOsmTileCacheEnabled()) {
    loadAndShowOsmTactileWaysLegacy(centerOverride || map.getCenter());
    return;
  }
  // 初回移行中だけ旧キャッシュを先に表示し、新区画の取得完了を待たせない。
  const legacyFeatures = loadOsmDisplayCache(centerOverride || map.getCenter());
  if (legacyFeatures.length && cachedOsmFeatures.length === 0) {
    cachedOsmFeatures = cloneSerializable(legacyFeatures) || [];
    showOsmTactileWaysOnMap(cachedOsmFeatures);
  }
  const loader = ensureOsmTileLoader();
  if (!loader) {
    loadAndShowOsmTactileWaysLegacy(centerOverride || map.getCenter());
    return;
  }
  loader.refresh(map.getBounds(), map.getCenter(), { mapZoom: map.getZoom() }).catch((error) => {
    console.error("[OsmTileCache] viewport refresh failed", error);
    if (!cachedOsmFeatures.length) showMapToast("保存済みのOSM情報を表示できませんでした。", 3200);
  });
  // 区画キャッシュは表示領域を優先し、従来の10km範囲も裏で補完する。
  if (!osmTactileLoadAbortController && loadOsmDisplayCache(centerOverride || map.getCenter()).length === 0) {
    loadAndShowOsmTactileWaysLegacy(centerOverride || map.getCenter());
  }
}

async function requestOwnedOsmRevert(recordId, button) {
  const text = getTactileSessionText();
  if (!window.confirm(text.deleteOsmConfirm)) return;
  if (!osmRevertQueue) {
    showMapToast("削除処理を開始できませんでした。ページを再読み込みしてください。", 4200);
    return;
  }
  if (button instanceof HTMLButtonElement) button.disabled = true;
  try {
    await osmRevertQueue.enqueue({ id: `osm-revert:${recordId}`, recordId });
    hideTactileSessionCard();
  } catch (error) {
    if (button instanceof HTMLButtonElement) button.disabled = false;
    showMapToast("削除要求を端末に保存できませんでした。", 4200);
  }
}

function bindStepByOsmRecordCard(layer, feature, displayPolyline) {
  const properties = feature && feature.properties || {};
  const recordId = String(properties.stepby_record_id || properties.stepby_owned_record_id || "");
  const ownerUserId = Number(properties.stepby_owner_user_id);
  if (!properties.stepby_recorded || !recordId) return;
  const openOriginal = latlng=>{
    setActiveTactileSessionPolyline(displayPolyline);
    openMapPathDetails(recordId,latlng,{ownerUserId,osmPublished:true,
      osmRecordId: properties.stepby_can_revert ? recordId : ""});
  };
  layer.stepByTapRecord={kind:"path",id:recordId,coords:displayPolyline.getLatLngs?.()||[displayPolyline.getLatLng()],
    open:openOriginal};
  layer.on("click", (event) => {
    if (event.originalEvent) L.DomEvent.stop(event.originalEvent);
    if(openAlphaMapTap(event,{kind:"path",id:recordId}))return;
    openOriginal(event.latlng);
  });
}

function openMapPathDetails(recordId,latlng,{ownerUserId=null,osmPublished=false,osmRecordId="",readOnly=false}={}) {
  renderTactileSessionCard(buildTactileSessionCardHtml(recordId,null,{loading:true,ownerUserId}),latlng);
  fetchTactileSessionInfo(recordId).then(sessionInfo=>{
    renderTactileSessionCard(buildTactileSessionCardHtml(recordId,sessionInfo,{
      ownerUserId:readOnly?null:osmPublished&&!Number.isFinite(ownerUserId)?sessionInfo.ownerUserId:ownerUserId,
      osmPublished,osmRecordId,
    }),latlng);
  }).catch(error=>{
    const text=getTactileSessionText();
    renderTactileSessionCard(buildTactileSessionCardHtml(recordId,null,{
      error:error?.message==="session_not_found"?text.notFound:text.fetchFailed,
      ownerUserId,
    }),latlng);
  });
}

// Leaflet/SVGでは完全透明な短い線の端が端末によって判定されにくいことがある。
// 太い線に加え、線上の各頂点と区間中央へ円形判定を置くことで、見える線を
// 中心とした同じ幅のタップ領域を確実に作る。
function createCenteredPolylineHitTarget(coordinates, color) {
  const hitLayers = [L.polyline(coordinates, {
    color,
    weight: 48,
    opacity: 0.001,
    lineCap: "round",
    lineJoin: "round",
    bubblingMouseEvents: false,
  })];
  const points = [];
  coordinates.forEach((point, index) => {
    points.push(point);
    if (index === 0) return;
    const previous = coordinates[index - 1];
    points.push([(previous[0] + point[0]) / 2, (previous[1] + point[1]) / 2]);
  });
  points.forEach((point) => {
    hitLayers.push(L.circleMarker(point, {
      radius: 24,
      stroke: false,
      fillColor: color,
      fillOpacity: 0.001,
      bubblingMouseEvents: false,
    }));
  });
  return L.featureGroup(hitLayers).addTo(map);
}

function showOsmTactileWaysOnMap(features) {
  clearOsmTactileWaysFromMap();

  features.forEach((feature) => {
    if (!feature || !feature.geometry || typeof feature.geometry.type !== "string") {
      return;
    }
    if (feature.geometry.type === "LineString") {
      if (!Array.isArray(feature.geometry.coordinates)) {
        return;
      }
      const coordinates = feature.geometry.coordinates
        .map(([lng, lat]) => [lat, lng])
        .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));

      if (coordinates.length < 2) {
        return;
      }

      const osmColor = feature.properties && feature.properties.stepby_recorded ? "#00b050" : "#0066ff";
      const isStepByRecord = Boolean(feature.properties &&
        feature.properties.stepby_recorded &&
        (feature.properties.stepby_record_id || feature.properties.stepby_owned_record_id));
      const polyline = L.polyline(coordinates, {
        color: osmColor,
        weight: 4,
        opacity: 0.9,
        // StepByの緑線は投稿者に関係なく、透明な専用レイヤーで詳細を開く。
        interactive: !isStepByRecord,
      }).addTo(map);
      polyline.options.stepByBaseColor = osmColor;
      osmTactileMarkers.push(polyline);
      if (isStepByRecord) {
        const hitTarget = createCenteredPolylineHitTarget(coordinates, osmColor);
        bindStepByOsmRecordCard(hitTarget, feature, polyline);
        osmTactileMarkers.push(hitTarget);
      }
      return;
    }

    if (feature.geometry.type === "Point") {
      const [lng, lat] = Array.isArray(feature.geometry.coordinates)
        ? feature.geometry.coordinates
        : [NaN, NaN];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return;
      }

      const osmColor = feature.properties && feature.properties.stepby_recorded ? "#00b050" : "#0066ff";
      const point = L.circleMarker([lat, lng], {
        radius: 4,
        color: osmColor,
        fillColor: osmColor,
        fillOpacity: 0.95,
        weight: 1,
      }).addTo(map);
      bindStepByOsmRecordCard(point, feature, point);
      osmTactileMarkers.push(point);
    }
  });

  console.log(`[showOsmTactileWaysOnMap] Displayed ${osmTactileMarkers.length} polylines`);
}

function clearOsmTactileWaysFromMap() {
  console.log(`[clearOsmTactileWaysFromMap] Removing ${osmTactileMarkers.length} displayed ways`);
  osmTactileMarkers.forEach((marker) => {
    map.removeLayer(marker);
  });
  osmTactileMarkers = [];
}

// OSM取得中にだけ中央ローディング表示を切り替える。
function setOsmLoadingVisible(visible) {
  if (!osmLoadingOverlayEl) {
    return;
  }
  if (visible) {
    osmLoadingOverlayEl.classList.remove("hidden");
    return;
  }
  osmLoadingOverlayEl.classList.add("hidden");
}

function getRoadInfoViewportRadiusKm(center) {
  try {
    const bounds = map.getBounds();
    const corners = [bounds.getNorthEast(), bounds.getSouthWest()];
    const farthestMeters = Math.max(...corners.map((corner) => map.distance(center, corner)));
    return Math.min(20, Math.max(1, farthestMeters * 1.2 / 1000));
  } catch (error) {
    return 1;
  }
}

function loadAndShowRoadInfoPoints() {
  refreshMapDisplaySettings();
  const requestSeq = ++roadInfoLoadRequestSeq;
  // 現在見えている地図範囲の地点情報ポイントを取得する。
  console.log("[loadAndShowRoadInfoPoints] Fetching road info points...");
  const center = map.getCenter();
  const params = new URLSearchParams({
    centerLat: center.lat.toString(),
    centerLng: center.lng.toString(),
    radiusKm: getRoadInfoViewportRadiusKm(center).toFixed(3),
  });
  if (shouldShowOnlyMyRoadInfo()) {
    params.set("mine", "1");
  }
  const visibility = alphaMapVisibility();
  if (visibility) params.set("visibility", visibility);
  fetchStepByMapLayer(`/api/road-info?${params.toString()}`, () => requestSeq === roadInfoLoadRequestSeq && shouldShowRoadInfo())
    .then((res) => {
      if (!res) return null;
      if (!res.ok) {
        throw new Error(`road-info fetch failed: ${res.status}`);
      }
      return res.json();
    })
    .then((data) => {
      if (requestSeq !== roadInfoLoadRequestSeq || !shouldShowRoadInfo() || visibility !== alphaMapVisibility()) {
        return;
      }
      if (!data || !Array.isArray(data.points)) {
        throw new Error("invalid road-info payload");
      }
      const visiblePoints = getVisibleRoadInfoPoints(data.points);
      cachedVisibleRoadInfoPoints = cloneSerializable(visiblePoints) || [];
      saveMapReturnCache();
      showRoadInfoPointsOnMap(visiblePoints, { preFiltered: true });
    })
    .catch((err) => {
      if (requestSeq !== roadInfoLoadRequestSeq) {
        return;
      }
      console.error("[loadAndShowRoadInfoPoints] Error:", err);
      if (window.APP_CONFIG?.ENVIRONMENT === "alpha") {
        showMapToast("地点情報を取得できませんでした。地図情報表示を入れ直すと再取得します。", 4500);
      } else {
        alert("地点情報データの取得に失敗しました。");
        clearRoadInfoPointsFromMap();
      }
    });
}

function showRoadInfoPointsOnMap(points, { preFiltered = false } = {}) {
  // 既存ピンを消してから最新結果だけを表示する。
  clearRoadInfoPointsFromMap();
  const visiblePoints = preFiltered ? points : getVisibleRoadInfoPoints(points);

  visiblePoints.forEach((point) => {
    const lat = Number(point && point.lat);
    const lng = Number(point && point.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return;
    }

    const pin = L.marker([lat, lng], {
      icon: bluePinIcon,
    }).addTo(map);
    const pointId=String(point.id);
    if(!/^[1-9]\d{0,17}$/.test(pointId)){
      pin.remove();
      return;
    }
    pin.stepByTapRecord={kind:"place",id:pointId,coords:[[lat,lng]],
      open:()=>openMapPointDetails(pointId),label:point.tags?.join?.("・")};
    pin.on("click", event => {
      if(openAlphaMapTap(event,{kind:"place",id:pointId}))return;
      openMapPointDetails(pointId);
    });
    roadInfoMarkers.push(pin);
  });

  console.log(`[showRoadInfoPointsOnMap] Displayed ${roadInfoMarkers.length}/${points.length} points`);
}

function openMapPointDetails(pointId) {
  if(!/^[1-9]\d{0,17}$/.test(String(pointId)))return;
  saveMapReturnCache();
  window.location.assign(AppPath.toApp(`/road_info_detail/Index.html?pointId=${pointId}`));
}

function clearRoadInfoPointsFromMap() {
  // 地点情報ピンレイヤーをすべて破棄する。
  console.log(`[clearRoadInfoPointsFromMap] Removing ${roadInfoMarkers.length} points`);
  roadInfoMarkers.forEach((marker) => {
    map.removeLayer(marker);
  });
  roadInfoMarkers = [];
}

function applyMapInfoVisibility() {
  refreshMapDisplaySettings();
  if (!isMapInfoEnabled()) {
    recordsLoadRequestSeq += 1;
    osmTactileLoadRequestSeq += 1;
    roadInfoLoadRequestSeq += 1;
    setRecordsLoadingVisible(false);
    setOsmLoadingVisible(false);
    if (osmTactileLoadAbortController) {
      osmTactileLoadAbortController.abort();
      osmTactileLoadAbortController = null;
    }
    if (osmTileLoader) osmTileLoader.cancel();
    window.clearTimeout(osmTactileViewportRefreshTimer);
    clearAllRecordsFromMap();
    clearOsmTactileWaysFromMap();
    clearRoadInfoPointsFromMap();
    return;
  }

  // 既にキャッシュがあれば再フェッチせずキャッシュから表示する。
  // 他画面からマップ画面に戻ったときに毎回APIを叩かないようにする目的。
  // キャッシュが無い場合（初回起動・キャッシュ期限切れ等）のみAPIから読み込む。
  if (shouldShowAppTactile()) {
    if (globalThis.APP_CONFIG?.ENVIRONMENT !== "alpha" && cachedVisibleSessionPaths.length > 0) {
      showAllSessionPathsOnMap(cachedVisibleSessionPaths, { preFiltered: true });
    } else {
      loadAndShowAllRecords();
    }
  } else {
    recordsLoadRequestSeq += 1;
    setRecordsLoadingVisible(false);
    clearAllRecordsFromMap();
  }

  if (shouldShowOsmTactile()) {
    if (cachedOsmFeatures.length > 0) {
      showOsmTactileWaysOnMap(cachedOsmFeatures);
    }
    // 保存済みデータを即時表示した後も、現在の表示範囲の不足・期限切れ区画を更新する。
    loadAndShowOsmTactileWays();
  } else {
    osmTactileLoadRequestSeq += 1;
    setOsmLoadingVisible(false);
    if (osmTactileLoadAbortController) {
      osmTactileLoadAbortController.abort();
      osmTactileLoadAbortController = null;
    }
    if (osmTileLoader) osmTileLoader.cancel();
    window.clearTimeout(osmTactileViewportRefreshTimer);
    clearOsmTactileWaysFromMap();
  }

  if (shouldShowRoadInfo()) {
    if (globalThis.APP_CONFIG?.ENVIRONMENT !== "alpha" && cachedVisibleRoadInfoPoints.length > 0) {
      showRoadInfoPointsOnMap(cachedVisibleRoadInfoPoints, { preFiltered: true });
    }
    // キャッシュは即時表示にだけ使い、現在の表示範囲を必ず再取得する。
    loadAndShowRoadInfoPoints();
  } else {
    roadInfoLoadRequestSeq += 1;
    clearRoadInfoPointsFromMap();
  }
}

// サーバーから設定を取得
// 依存設定の読込後に、初期レイヤーと現在地追跡を起動する。
function loadConfig() {
  return authFetch("/api/config")
    .then((res) => {
      if (!res.ok) {
        throw new Error("config fetch failed");
      }
      return res.json();
    })
    .then((config) => {
      if (typeof config.clientMinIntervalMs === "number") {
        MIN_REQUEST_INTERVAL_MS = config.clientMinIntervalMs;
        console.log(`[Config] Client min interval set to: ${MIN_REQUEST_INTERVAL_MS}ms`);
      }
    })
    .catch((err) => {
      console.warn("[Config] Failed to load config, using default:", err);
    });
}

initTraceTagUiEvents();
initSafetyConfirmModal();
initRecordUploadQueue();
initOsmRevertQueue();

if ("geolocation" in navigator) {
  const options = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };
  const alphaLocation = window.APP_CONFIG?.ENVIRONMENT === "alpha";
  const approximateOptions = { enableHighAccuracy: false, timeout: 8000, maximumAge: 0 };
  let approximatePending = false;
  let lastLocationNoticeAt = 0;

  function reportAlphaLocationError(err) {
    if (!alphaLocation || latestLocation || Date.now() - lastLocationNoticeAt < 30000) return;
    lastLocationNoticeAt = Date.now();
    showMapToast(err?.code === 1
      ? "位置情報が拒否されました。ブラウザと端末の位置情報設定を確認してください。"
      : "位置情報の許可はあっても、端末から現在地を取得できませんでした。「現在地中央」を入れ直して再試行できます。", 6500);
  }

  function requestApproximatePosition() {
    if (!alphaLocation || latestLocation || approximatePending || document.visibilityState !== "visible") return;
    approximatePending = true;
    navigator.geolocation.getCurrentPosition(pos => {
      approximatePending = false;
      // 高精度の位置が先に届いていたら、精度の低い結果で上書きしない。
      if (!latestLocation) handleNewLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
    }, err => {
      approximatePending = false;
      logMapEvent("gps_fallback_failed", {level:"warn",message:`geolocation_code_${err?.code}`});
      reportAlphaLocationError(err);
    }, approximateOptions);
  }

  function requestPosition(force = false) {
    // 手動リクエスト用
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        handleNewLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      (err) => {
        console.error("[Geolocation] getCurrentPosition error:", err);
        logMapEvent("gps_position_failed", { level: "warn", message: `geolocation_code_${err && err.code}` });
        if (alphaLocation) {
          if (err?.code === 1) reportAlphaLocationError(err);
          else requestApproximatePosition();
        } else if (err && err.code === 1) showMapToast("位置情報を利用できません。iPhoneとSafariの位置情報の許可を確認してください。", 6500);
        if (!latestLocation && coordsEl) {
          coordsEl.textContent = "Lat: unavailable, Lng: unavailable";
        }
        if (!latestLocation && lastUpdatedEl) {
          lastUpdatedEl.textContent = "Last update: error";
        }
      },
      options
    );
  }

  let watchId = null;
  let gpsWatchdogTimer = null;
  let watchErrorRestartTimer = null;

  function startWatching() {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
    }
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        // OSから位置情報が届くたびに処理
        handleNewLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      (err) => {
        console.error("[Geolocation] watchPosition error:", err);
        // 一時的な測位失敗やOS側watch停止は、画面を開き直さなくても復旧させる。
        // 権限拒否は再試行しても解消しないため自動再起動しない。
        if (err && err.code !== 1 && document.visibilityState === "visible") {
          if (watchErrorRestartTimer !== null) clearTimeout(watchErrorRestartTimer);
          watchErrorRestartTimer = setTimeout(() => {
            watchErrorRestartTimer = null;
            refreshLocationTracking("watch_error");
          }, 3000);
        }
      },
      options
    );
  }

  function refreshLocationTracking(reason = "manual") {
    // 一部のモバイルブラウザはPWA復帰後に既存watchが止まるため、単発取得と
    // watchの張り直しをセットで実行する。
    const now = Date.now();
    if (reason === "watchdog" && now - lastGpsWatchRestartAt < GPS_WATCH_RESTART_COOLDOWN_MS) return;
    lastGpsWatchRestartAt = now;
    requestPosition(true);
    startWatching();
    logMapEvent("gps_watch_restart", {
      category: "navigation",
      path: window.location.pathname,
      method: "WATCH",
      message: `Geolocation watch restarted: ${reason}`,
    });
  }

  function checkLocationWatchHealth() {
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    if (lastLiveGpsReceivedAt > 0 && now - lastLiveGpsReceivedAt < GPS_WATCH_STALE_MS) return;
    refreshLocationTracking("watchdog");
  }

  function startLocationWatchdog() {
    if (gpsWatchdogTimer !== null) clearInterval(gpsWatchdogTimer);
    gpsWatchdogTimer = setInterval(checkLocationWatchHealth, GPS_WATCHDOG_INTERVAL_MS);
  }

  // 起動時はまずローカルキャッシュの位置を表示し、無ければ従来どおりGPS待ち表示にする。
  const cachedLocation = loadLastKnownLocation();
  const hasCachedLocation = applyCachedLocation(cachedLocation);
  if (!hasCachedLocation) {
    if (coordsEl) {
      coordsEl.textContent = "Lat: locating..., Lng: locating...";
    }
    if (rawCoordsEl) {
      rawCoordsEl.textContent = "Raw: locating..., locating...";
    }
  }

  // 設定を読み込んでから位置情報取得を開始
  // API応答待ちでGPS開始・ボタン登録まで止めない。特に古いSafariの復帰時に重要。
  Promise.resolve().then(() => {
    void loadConfig();
    logMapEvent("map_gps_bootstrap_start", {
      category: "navigation",
      path: window.location.pathname,
      method: "LOAD",
      message: "Starting GPS bootstrap after config load",
    });
    void (async () => { try {
      await loadCurrentUserId();
      restoreAlphaMapReturnState();
      showPendingRoadInfoShareOutcomes();
      await requireOsmConnectionBeforeMapUse();
      await loadCurrentUserProStatus();
      void alphaRouteOverlay?.refresh();
      if (latestLocation) void requestSnappedLocation(latestLocation.lat, latestLocation.lng,
        latestLocation.accuracy, latestLocation.fixSequence);
      applyMapInfoVisibility();
    } catch (error) {
      logMapEvent("map_gps_bootstrap_partial", {
        category: "auth",
        level: "warn",
        message: error && error.message ? String(error.message) : "map bootstrap failed before gps start",
      });
      if (error && (error.message === "unauthorized" || error.message === "invalid_user" || error.message === "osm_required")) {
        return;
      }
    } })();
    // watchPositionの初回通知が遅い端末向けに、単発取得も同時に開始する。
    refreshLocationTracking("bootstrap");
    startLocationWatchdog();
    logMapEvent("gps_watch_start", {
      category: "navigation",
      path: window.location.pathname,
      method: "WATCH",
      message: "Geolocation watch started",
    });
    
    // 2秒おきに最新の位置情報を読み取って送信する（ポーリング）
    setInterval(pollAndSendLocation, 2000);

    updateRecordButton();
    applyPersistedHomeToggleState();
    restoreMapReturnCache();
    
    // レコードボタンのイベントハンドラー
    if (recordActionBtn) {
      recordActionBtn.addEventListener("click", async () => {
        if (isHandlingRecordToggle || isHandlingPauseToggle) {
          updateRecordButton();
          return;
        }
        isHandlingRecordToggle = true;
        recordActionBtn.disabled = true;
        if (pauseActionBtn) {
          pauseActionBtn.disabled = true;
        }

        const nextEnabled = !recordEnabled;
        if (nextEnabled && !currentUserId) {
          showMapToast("ログイン状態を確認しています。少し待ってからもう一度お試しください。", 4000);
          isHandlingRecordToggle = false;
          recordActionBtn.disabled = false;
          if (pauseActionBtn) pauseActionBtn.disabled = false;
          return;
        }
        try {
          if (nextEnabled) {
            if (window.APP_CONFIG?.ENVIRONMENT === "alpha" && isCurrentUserPro) {
              void loadAlphaTraceTags().catch(() => {});
            }
            // レコードON：前回の黄緑線を削除し、新しいセッション開始
            if (tracePolyline) {
              map.removeLayer(tracePolyline);
              tracePolyline = null;
            }
            resetRecordingState();
            recordEnabled = true;
            recordPaused = false;
            saveRecordingStateToStorage();
            await startRecordingSession();
            updateRecordButton();
            console.log(`[Record] Started recording session=${currentSessionId}`);
          } else {
            // レコードOFF：記録開始以降の全セッションをまとめて確認
            recordEnabled = false;
            recordPaused = false;
            saveRecordingStateToStorage();

            updateRecordButton();
            console.log(
              `[Record] Stop requested. totalRaw=${recordedRawPoints.length}, totalSnapped=${recordedSnappedPoints.length}, activeSession=${currentSessionId || "none"}`
            );
            try {
              await handleRecordStopWithConfirmation();
              markTrailDotsAsIdle();
              resetRecordingState();
            } catch (error) {
              // 予期しない通信・地図処理エラーで確認画面を開けなかった場合は、
              // 記録内容を消さず記録中へ戻し、もう一度停止操作を試せるようにする。
              console.error("[Record] Failed to open or finish confirmation:", error);
              logRecordingDiagnostic("record_confirmation_failed", { reason: String(error.message || error).slice(0, 120) });
              closeTraceConfirmModal();
              recordEnabled = true;
              recordPaused = false;
              saveRecordingStateToStorage();
              alert("確認画面を開けませんでした。記録は保持されています。もう一度、記録終了を押してください。");
            }
          }
        } catch (error) {
          console.error("[Record] Session start failed:", error);
          saveRecordingStateToStorage();
          alert("記録開始をサーバーへ保存できませんでした。端末の記録は保持されています。通信状況を確認してください。");
        } finally {
          isHandlingRecordToggle = false;
          recordActionBtn.disabled = false;
          if (pauseActionBtn) {
            pauseActionBtn.disabled = false;
          }
          updateRecordButton();
        }
      });
    }
    if (pauseActionBtn) {
      pauseActionBtn.addEventListener("click", async () => {
        if (!recordEnabled || isHandlingRecordToggle || isHandlingPauseToggle) {
          return;
        }
        isHandlingPauseToggle = true;
        pauseActionBtn.disabled = true;
        if (recordActionBtn) {
          recordActionBtn.disabled = true;
        }
        try {
          if (!recordPaused) {
            const pausedSessionId = currentSessionId;
            // 表示だけ先に切り替えて、体感遅延をなくす。
            recordPaused = true;
            saveRecordingStateToStorage();
            updateRecordButton();

            const persistResult = await persistCurrentSessionWithoutConfirmation();
            if (!persistResult.success) {
              recordPaused = false;
              saveRecordingStateToStorage();
              updateRecordButton();
              alert("一時停止時の保存に失敗しました。通信状況を確認してもう一度お試しください。");
              return;
            }
            currentSessionId = null;
            currentSessionStartedAt = null;
            clearCurrentSessionPoints();
            markTrailDotsAsIdle();
            console.log(`[Pause] Paused. session=${pausedSessionId || "none"}`);
          } else {
            await startRecordingSession();
            recordPaused = false;
            console.log(`[Pause] Resumed with session=${currentSessionId}`);
          }
        } catch (error) {
          console.error("[Pause] Session persistence failed:", error);
          // Keep the session and its points available for another pause/end attempt.
          recordPaused = false;
          saveRecordingStateToStorage();
          alert("一時停止・再開の保存に失敗しました。記録は保持されています。通信状況を確認してもう一度お試しください。");
        } finally {
          isHandlingPauseToggle = false;
          pauseActionBtn.disabled = false;
          if (recordActionBtn) {
            recordActionBtn.disabled = false;
          }
          updateRecordButton();
        }
      });
    }
    
    bindToggleCards();

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refreshLocationTracking("visibility");
    });
    window.addEventListener("pageshow", () => {
      refreshLocationTracking("pageshow");
    });
    window.addEventListener("focus", () => checkLocationWatchHealth());

    if (toggleShowMapInfoBtn) {
      toggleShowMapInfoBtn.addEventListener("change", () => {
        console.log(`[toggleShowMapInfo] showMapInfo=${toggleShowMapInfoBtn.checked}`);
        saveMapInfoVisibility(toggleShowMapInfoBtn.checked);
        if (toggleShowMapInfoBtn.checked) {
          // ユーザーが明示的にONに切り替えたタイミングは、現在の地図中心位置を基準に
          // 再フェッチさせる（画面遷移復帰時のキャッシュ表示と区別する目的）。
          cachedVisibleSessionPaths = [];
          if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") cachedOsmFeatures = [];
          cachedVisibleRoadInfoPoints = [];
        }
        applyMapInfoVisibility();
        saveMapReturnCache();
      });
    }
    // 初期化中にユーザーが先にトグルを変更した場合でも表示状態を同期する。
    applyMapInfoVisibility();

    // 現在地の中央表示トグル（ログのみ）
    if (toggleCenterCurrentBtn) {
      toggleCenterCurrentBtn.addEventListener("change", () => {
        console.log(`[toggleCenterCurrent] centerCurrentLocation=${toggleCenterCurrentBtn.checked}`);
        saveCenterCurrentEnabled(toggleCenterCurrentBtn.checked);
        // ユーザーが明示的にトグルを切り替えたら、復帰直後の自動中央追従抑止を解除する。
        suppressAutoCenterAfterReturn = false;
        if (alphaLocation && toggleCenterCurrentBtn.checked && !latestLocation) refreshLocationTracking("center_toggle");
        recenterToLatestLocation();
        saveMapReturnCache();
      });
    }
    
  });

} else {
  const cachedLocation = loadLastKnownLocation();
  const hasCachedLocation = applyCachedLocation(cachedLocation);
  if (!hasCachedLocation) {
    if (coordsEl) {
      coordsEl.textContent = "Lat: unavailable, Lng: unavailable";
    }
    if (rawCoordsEl) {
      rawCoordsEl.textContent = "Raw: unavailable, unavailable";
    }
    if (lastUpdatedEl) {
      lastUpdatedEl.textContent = "Last update: --:--:--";
    }
  }
}

// ===== 共通トーストと地点情報投稿完了通知 =====
let mapToastTimer = null;
function showMapToast(message, durationMs = 2800) {
  const toastEl = document.getElementById("map-toast");
  if (!toastEl) return;
  const textEl = toastEl.querySelector(".map-toast-text");
  if (textEl) textEl.textContent = String(message || "");
  if (mapToastTimer) clearTimeout(mapToastTimer);
  toastEl.classList.remove("hidden");
  requestAnimationFrame(() => toastEl.classList.add("visible"));
  mapToastTimer = setTimeout(() => {
    toastEl.classList.remove("visible");
    setTimeout(() => toastEl.classList.add("hidden"), 300);
    mapToastTimer = null;
  }, durationMs);
}

// post_road からの遷移直後にトーストを表示する。
// post_road 側で端末の永続キューに保存し、sessionStorage にフラグを置く。
// 戻るで遷移したときはbfcacheから復元されるためIIFEは再実行されない。pageshow（persistedありなし両方）で毎回チェックする。
function showRoadInfoPostToastIfNeeded() {
  showPendingRoadInfoShareOutcomes();
  let flag = null;
  try { flag = sessionStorage.getItem("roadInfoPostJustSubmitted.v1"); } catch (e) {}
  if (!flag) return;
  try { sessionStorage.removeItem("roadInfoPostJustSubmitted.v1"); } catch (e) {}
  const lang = getCurrentLanguage();
  const messages = {
    ja: "地点情報を受け付けました。保存処理は裏で続けています。",
    en: "Road information queued. Saving continues in the background.",
    hi: "सड़क की जानकारी कतार में है। सहेजना पृष्ठभूमि में जारी है।",
  };
  showMapToast(messages[lang] || messages.ja);
}

function showPendingRoadInfoShareOutcomes() {
  if(!currentUserId)return false;
  const key="roadInfoShareOutcomes.v1."+currentUserId;
  let outcomes;
  try {
    outcomes=JSON.parse(sessionStorage.getItem(key)||"[]");
    sessionStorage.removeItem(key);
  }catch{return false;}
  let shown=false;
  if(Array.isArray(outcomes))for(const outcome of outcomes)if(showRecordShareOutcome(outcome))shown=true;
  return shown;
}

window.addEventListener("stepby:road-info-queue", (event) => {
  const detail = event && event.detail || {};
  if (detail.status === "completed") {
    if (typeof map !== "undefined" && map && shouldShowRoadInfo()) loadAndShowRoadInfoPoints();
    if(!detail.shareOutcome||detail.shareOutcome==="shared")showMapToast("地点情報を保存しました。", 3000);
    else if(String(currentUserId)===String(detail.ownerUserId)){
      if(!showPendingRoadInfoShareOutcomes())showRecordShareOutcome(detail.shareOutcome);
    }
  }
  if (detail.status === "retry") showMapToast("地点情報は端末に保存されています。しばらくしてから自動で再送します。", 4200);
  if (detail.status === "blocked") {
    const message = detail.httpStatus === 413 ? "写真のサイズを確認してください。投稿は端末に残っています。"
      : ["legacy_owner_confirmation_required", "owner_mismatch", "auth_required"].includes(detail.reason)
        ? "未送信の地点情報があります。地図のメニューから確認してください。"
        : "投稿を保存できませんでした。地点情報は端末に残っています。";
    showMapToast(message, 5000);
  }
  void updateRoadInfoRecoveryButton();
});

async function updateRoadInfoRecoveryButton() {
  const button = document.getElementById("road-info-recovery");
  if (!button || !window.StepByRoadInfoQueue) return;
  try {
    const jobs = (await window.StepByRoadInfoQueue.pending()).filter(job => job.status === "blocked");
    button.hidden = jobs.length === 0;
    button.textContent = `未送信の地点情報を確認（${jobs.length}件）`;
  } catch (_) { /* 端末キューは消さず、次の画面復帰で再確認する。 */ }
}

async function recoverPendingRoadInfo() {
  const button = document.getElementById("road-info-recovery");
  if (!button || !window.StepByRoadInfoQueue) return;
  button.disabled = true;
  try {
    const response = await authFetch("/auth/me", { cache: "no-store" });
    if (!response.ok) throw new Error("auth_required");
    const current = await response.json();
    const user = current.user || {};
    const jobs = (await window.StepByRoadInfoQueue.pending()).filter(job => job.status === "blocked");
    for (const job of jobs) {
      if (job.payload.ownerUserId && Number(job.payload.ownerUserId) !== Number(user.userId)) {
        alert("別のアカウントの投稿が端末に残っています。記録したアカウントでログインし直してください。");
        continue;
      }
      let original;
      try { original = JSON.parse(job.payload.body); } catch (_) {
        alert("投稿データを確認できませんでした。データは削除せず端末に保持しています。");
        continue;
      }
      const preview = `日時: ${new Date(job.createdAt).toLocaleString()}\n場所: ${original.lat}, ${original.lng}\n内容: ${String(original.detail || "（説明なし）").slice(0, 200)}`;
      const ownerCheck = job.payload.ownerUserId ? "" : "\nこの投稿がご自身のものであることを確認してください。";
      if (!confirm(`${preview}\n\n現在のアカウント「${user.username || "ログイン中のユーザー"}」で再送しますか？${ownerCheck}`)) continue;
      await window.StepByRoadInfoQueue.recover(job.id, { confirmLegacyOwner: true });
    }
  } catch (_) {
    alert("再送できませんでした。ログイン状態を確認してから、もう一度お試しください。投稿は端末に残っています。");
  } finally {
    button.disabled = false;
    void updateRoadInfoRecoveryButton();
  }
}
document.getElementById("road-info-recovery")?.addEventListener("click", recoverPendingRoadInfo);
void updateRoadInfoRecoveryButton();
window.addEventListener("pageshow", () => {
  void window.StepByRoadInfoQueue?.flush();
  void updateRoadInfoRecoveryButton();
});

// 初回ロードと bfcache 復元の両方で動くよう、pageshow と DOMContentLoaded 両方にフックする。
showRoadInfoPostToastIfNeeded();
window.addEventListener("pageshow", () => {
  showRoadInfoPostToastIfNeeded();
});
