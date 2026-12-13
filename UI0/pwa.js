// このファイルは UI0 の PWA 起動時に必要な共通初期化と表示補助を担当する。
(() => {
  const ACCESS_TOKEN_KEY = "access_token.v1";
  const PROFILE_CACHE_KEY = "cached_profile_user.v1";
  const DEFAULT_APP_BASE_PATH = "/StepBy/UI0";
  const DEFAULT_API_BASE_URL = "https://stepby-api-8-229-191-182.sslip.io";

  function normalizeBasePath(value) {
    const trimmed = String(value || "").trim();
    if (!trimmed) {
      return "";
    }
    const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    return withLeading.replace(/\/+$/, "");
  }

  function normalizeBaseUrl(value) {
    return String(value || "").trim().replace(/\/+$/, "");
  }

  function getConfig() {
    const cfg = window.APP_CONFIG || {};
    return {
      appBasePath: normalizeBasePath(
        typeof cfg.APP_BASE_PATH === "string" ? cfg.APP_BASE_PATH : DEFAULT_APP_BASE_PATH
      ),
      apiBaseUrl: normalizeBaseUrl(
        typeof cfg.API_BASE_URL === "string" ? cfg.API_BASE_URL : DEFAULT_API_BASE_URL
      ),
    };
  }

  function toApi(path) {
    const safePath = String(path || "");
    if (!safePath) {
      return safePath;
    }
    if (/^https?:\/\//i.test(safePath)) {
      return safePath;
    }
    const { apiBaseUrl } = getConfig();
    if (safePath.startsWith("/api/") || safePath.startsWith("/auth/")) {
      return `${apiBaseUrl}${safePath}`;
    }
    return safePath;
  }

  function getAccessToken() {
    try {
      const token = window.localStorage.getItem(ACCESS_TOKEN_KEY);
      return token && String(token).trim() ? token : "";
    } catch {
      return "";
    }
  }

  function getProfileCacheStorage() {
    return getProfileCacheStorages()[0] || null;
  }

  function getProfileCacheStorages() {
    const storages = [];
    try {
      if (window.localStorage) {
        storages.push(window.localStorage);
      }
    } catch {
      // ignore storage access errors
    }
    try {
      if (window.sessionStorage && !storages.includes(window.sessionStorage)) {
        storages.push(window.sessionStorage);
      }
    } catch {
      // ignore storage access errors
    }
    return storages;
  }

  function loadCachedProfileUser() {
    try {
      for (const storage of getProfileCacheStorages()) {
        const raw = storage.getItem(PROFILE_CACHE_KEY);
        if (!raw) {
          continue;
        }
        return JSON.parse(raw);
      }
      return null;
    } catch {
      return null;
    }
  }

  function saveCachedProfileUserIsPro(isPro) {
    try {
      const storages = getProfileCacheStorages();
      if (!storages.length) {
        return;
      }
      const existing = loadCachedProfileUser();
      if (!existing || typeof existing !== "object") {
        return;
      }
      const serialized = JSON.stringify({
        ...existing,
        isPro,
      });
      storages.forEach((storage) => {
        storage.setItem(PROFILE_CACHE_KEY, serialized);
      });
    } catch {
      // ignore storage errors
    }
  }

  function authFetch(input, init) {
    const authTokenApi = window.AuthToken || null;
    if (authTokenApi && typeof authTokenApi.authFetch === "function") {
      return authTokenApi.authFetch(input, init);
    }

    const options = { ...(init || {}) };
    options.headers = new Headers(options.headers || {});
    if (!options.headers.has("Authorization")) {
      const token = getAccessToken();
      if (token) {
        options.headers.set("Authorization", `Bearer ${token}`);
      }
    }
    if (options.credentials == null) {
      options.credentials = "include";
    }

    const target = typeof input === "string" ? toApi(input) : input;
    return fetch(target, options);
  }

  function parseIsPro(payload) {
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

  async function applyGlobalProBadge() {
    const titleEl = document.querySelector(".app-bar .app-bar-title");
    if (!titleEl && !document.querySelector(".map-app-bar-actions")) {
      return;
    }

    let badgeEl = titleEl?.querySelector(".pro-badge");
    if (titleEl && !badgeEl) {
      badgeEl = document.createElement("span");
      badgeEl.className = "pro-badge";
      badgeEl.textContent = "PRO";
      titleEl.appendChild(badgeEl);
    }
    if (badgeEl) badgeEl.style.display = "none";

    const cachedUser = loadCachedProfileUser();
    if (cachedUser && typeof cachedUser.isPro === "boolean") {
      if (badgeEl) badgeEl.style.display = cachedUser.isPro ? "inline-flex" : "none";
      renderAlphaRouteNav(cachedUser.isPro && Boolean(getAccessToken()));
    }

    try {
      const res = await authFetch("/api/pro-status", { cache: "no-store" });
      if (!res.ok) {
        if (badgeEl) badgeEl.style.display = "none";
        if (res.status === 401 || res.status === 403) renderAlphaRouteNav(false);
        return;
      }
      const payload = await res.json().catch(() => null);
      const isPro = parseIsPro(payload);
      if (typeof isPro === "boolean") {
        saveCachedProfileUserIsPro(isPro);
        renderAlphaRouteNav(isPro);
      }
      if (badgeEl) badgeEl.style.display = isPro === true ? "inline-flex" : "none";
    } catch {
      if (badgeEl && !(cachedUser && typeof cachedUser.isPro === "boolean")) {
        badgeEl.style.display = "none";
      }
    }
  }

  function renderAlphaRouteNav(isPro) {
    if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return;
    const actions = document.querySelector(".app-bar .app-bar-actions");
    const profile = actions?.querySelector('a[href*="/profile/"]');
    if (!profile) return;
    const existing = actions.querySelector(".alpha-route-nav");
    if (!isPro) {
      existing?.remove();
      actions.classList.remove("has-alpha-route-nav");
      return;
    }
    if (existing) return;
    const { appBasePath } = getConfig();
    const nav = document.createElement("a");
    nav.className = "app-bar-icon-link alpha-route-nav";
    if (actions.classList.contains("map-app-bar-actions")) nav.classList.add("map-app-bar-action");
    nav.href = `${appBasePath}/route/Index.html`;
    nav.setAttribute("aria-label", document.documentElement.lang === "ja" ? "経路情報作成" : "Create a route");
    if (location.pathname === `${appBasePath}/route/Index.html`) {
      nav.classList.add("is-current");
      nav.setAttribute("aria-current", "page");
    }
    const icon = document.createElement("img");
    icon.src = `${appBasePath}/assets/buttons/route_white.png`;
    icon.alt = "";
    nav.append(icon);
    profile.before(nav);
    actions.classList.add("has-alpha-route-nav");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyGlobalProBadge);
  } else {
    applyGlobalProBadge();
  }

  if ("serviceWorker" in navigator) {
    const { appBasePath } = getConfig();
    const swPath = `${appBasePath}/sw.js`;

    let refreshing = false;

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) {
        return;
      }
      refreshing = true;
      console.log("[PWA] New service worker activated, reloading...");
      window.location.reload();
    });

    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register(swPath)
        .then((registration) => {
          console.log("[PWA] Service Worker registered");

          setInterval(() => {
            console.log("[PWA] Checking for updates...");
            registration.update().catch(() => {
              // ignore update errors
            });
          }, 60 * 60 * 1000);

          registration.update().catch(() => {
            // ignore update errors
          });

          if (registration.waiting) {
            console.log("[PWA] New service worker waiting, activating automatically...");
            registration.waiting.postMessage({ type: "SKIP_WAITING" });
          }

          registration.addEventListener("updatefound", () => {
            const newWorker = registration.installing;
            console.log("[PWA] New service worker found");

            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                console.log("[PWA] New service worker installed, activating automatically...");
                newWorker.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
        })
        .catch(() => {
          // ignore registration errors
        });
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        navigator.serviceWorker.ready.then((registration) => {
          registration.update().catch(() => {
            // ignore update errors
          });
        });
      }
    });
  }
})();
