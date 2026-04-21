(function () {
  function ensureToastStack() {
    var stack = document.getElementById("toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "toast-stack";
      stack.className = "toast-stack";
      document.body.appendChild(stack);
    }
    return stack;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatCurrency(amount) {
    var numeric = Number(amount || 0);
    return new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: "RUB",
      minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(numeric);
  }

  function formatDate(value) {
    if (!value) {
      return "—";
    }

    var date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return "—";
    }

    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  function pluralizeRu(value, one, few, many) {
    var mod10 = value % 10;
    var mod100 = value % 100;
    if (mod10 === 1 && mod100 !== 11) {
      return one;
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
      return few;
    }
    return many;
  }

  function formatRentalUnit(unit, duration) {
    var count = Number(duration || 0);
    if (unit === "hour") {
      return count + " " + pluralizeRu(count, "час", "часа", "часов");
    }
    return count + " " + pluralizeRu(count, "сутки", "суток", "суток");
  }

  function showToast(message, type) {
    var stack = ensureToastStack();
    var toast = document.createElement("div");
    toast.className = "toast " + (type || "info");
    toast.textContent = message;
    stack.appendChild(toast);

    window.setTimeout(function () {
      toast.remove();
    }, 3600);
  }

  var ERROR_CODE_MESSAGES = {
    client_exists: "Клиент с таким паспортом уже существует",
  };

  function formatValidationIssue(issue) {
    var loc = Array.isArray(issue && issue.loc) ? issue.loc : [];
    var field = loc.length ? loc[loc.length - 1] : null;
    var msg = issue && typeof issue.msg === "string" ? issue.msg : "Некорректное значение";
    return field ? field + ": " + msg : msg;
  }

  function extractErrorMessage(payload, fallbackMessage) {
    if (!payload) {
      return fallbackMessage;
    }

    if (typeof payload.detail === "string") {
      return payload.detail;
    }

    if (Array.isArray(payload.detail) && payload.detail.length) {
      return payload.detail.map(formatValidationIssue).join("; ");
    }

    if (payload.detail && typeof payload.detail.error === "string") {
      return ERROR_CODE_MESSAGES[payload.detail.error] || payload.detail.error;
    }

    if (typeof payload.error === "string") {
      return ERROR_CODE_MESSAGES[payload.error] || payload.error;
    }

    return fallbackMessage;
  }

  function buildError(message, status, data) {
    var error = new Error(message);
    error.status = status;
    error.data = data;
    return error;
  }

  async function apiRequest(path, options) {
    var config = options || {};
    var headers = new Headers(config.headers || {});
    var requestConfig = {
      method: config.method || "GET",
      credentials: "include",
      headers: headers,
      redirectOn401: config.redirectOn401 !== false,
    };

    if (config.body !== undefined) {
      if (config.body instanceof FormData) {
        requestConfig.body = config.body;
      } else {
        headers.set("Content-Type", "application/json");
        requestConfig.body = JSON.stringify(config.body);
      }
    }

    var response = await fetch(path, requestConfig);

    if (response.status === 401) {
      if (requestConfig.redirectOn401 && window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
      throw buildError("Сессия истекла", 401, null);
    }

    if (response.status === 204) {
      return null;
    }

    var contentType = response.headers.get("content-type") || "";
    var payload = null;

    if (contentType.includes("application/json")) {
      payload = await response.json();
    } else {
      payload = await response.text();
    }

    if (!response.ok) {
      throw buildError(
        extractErrorMessage(payload, "Не удалось выполнить запрос"),
        response.status,
        payload
      );
    }

    return payload;
  }

  function setButtonLoading(button, isLoading, loadingText) {
    if (!button) {
      return;
    }

    if (!button.dataset.defaultText) {
      button.dataset.defaultText = button.textContent.trim();
    }

    button.disabled = Boolean(isLoading);
    button.textContent = isLoading ? loadingText || "Загрузка..." : button.dataset.defaultText;
  }

  function digitsOnly(value) {
    return String(value || "").replace(/\D+/g, "");
  }

  function getStatusClass(status) {
    var map = {
      "в наличии": "status-available",
      "активен": "status-active",
      "сдана": "status-rented",
      "возвращён": "status-returned",
      "на ремонте": "status-repair",
      "списана": "status-disposed",
    };
    return map[status] || "status-draft";
  }

  function renderStatusBadge(status) {
    return (
      '<span class="status-badge ' +
      getStatusClass(status) +
      '">' +
      escapeHtml(status) +
      "</span>"
    );
  }

  function buildContractUrl(orderNumber) {
    var safeNumber = encodeURIComponent(String(orderNumber));
    return new URL("/api/v1/orders/" + safeNumber + "/contract", window.location.origin).toString();
  }

  function openContract(orderNumber) {
    window.open(buildContractUrl(orderNumber), "_blank", "noopener");
  }

  window.AppUtils = {
    apiRequest: apiRequest,
    buildContractUrl: buildContractUrl,
    digitsOnly: digitsOnly,
    escapeHtml: escapeHtml,
    formatCurrency: formatCurrency,
    formatDate: formatDate,
    formatRentalUnit: formatRentalUnit,
    getStatusClass: getStatusClass,
    openContract: openContract,
    renderStatusBadge: renderStatusBadge,
    setButtonLoading: setButtonLoading,
    showToast: showToast,
  };
})();
