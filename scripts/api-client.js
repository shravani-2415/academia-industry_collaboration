/* ==========================================================================
   Shared API Client Adapter (/api/v1 + CSRF + Configurable Base URL)
   ========================================================================== */

(() => {
  const metaBase = document.querySelector('meta[name="portal-api-base"]');
  const isLocalHost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  const defaultBackendOrigin = isLocalHost
    ? `http://${window.location.hostname}:8000`
    : "https://academia-industry-collaboration.onrender.com";
  const configuredBase = (
    window.PORTAL_API_BASE ||
    (metaBase ? metaBase.getAttribute("content") : "") ||
    (window.location.port === "8000" ? "" : defaultBackendOrigin)
  ).replace(/\/+$/, "");

  const CSRF_KEY = "portal_csrf_token";
  let memoryCsrf = "";

  function getCsrfToken() {
    if (memoryCsrf) return memoryCsrf;
    try {
      return window.sessionStorage.getItem(CSRF_KEY) || "";
    } catch {
      return "";
    }
  }

  function setCsrfToken(token) {
    memoryCsrf = token || "";
    try {
      if (token) window.sessionStorage.setItem(CSRF_KEY, token);
      else window.sessionStorage.removeItem(CSRF_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function normalizeApiUrl(rawUrl) {
    if (typeof rawUrl !== "string") return rawUrl;
    if (rawUrl.startsWith("/api/") && !rawUrl.startsWith("/api/v1/")) {
      return `${configuredBase}/api/v1/${rawUrl.slice(5)}`;
    }
    if (rawUrl.startsWith("/api/v1/")) {
      return `${configuredBase}${rawUrl}`;
    }
    return rawUrl;
  }

  const nativeFetch = window.fetch.bind(window);

  window.fetch = async function portalFetch(input, init) {
    const urlStr = typeof input === "string" ? input : input && input.url ? input.url : "";
    const targetUrl = normalizeApiUrl(urlStr);
    const isApi = targetUrl.includes("/api/");
    const opts = { ...(init || {}) };

    if (isApi) {
      opts.credentials = opts.credentials || "include";
      const method = String(opts.method || "GET").toUpperCase();
      if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
        const csrf = getCsrfToken();
        if (csrf) {
          const headers = new Headers(opts.headers || {});
          if (!headers.has("X-CSRF-Token")) {
            headers.set("X-CSRF-Token", csrf);
          }
          opts.headers = headers;
        }
      }
    }

    const res = await nativeFetch(typeof input === "string" ? targetUrl : input, opts);
    if (isApi && res.headers.get("content-type")?.includes("application/json")) {
      try {
        const cloned = res.clone();
        const data = await cloned.json();
        if (data && typeof data.csrfToken === "string") {
          setCsrfToken(data.csrfToken);
        }
      } catch {
        // Ignore parse issues on cloned response
      }
    }
    return res;
  };

  window.PortalApi = {
    baseUrl: configuredBase,
    getCsrfToken,
    setCsrfToken,
    normalizeApiUrl
  };
})();
