(function () {
  var apiRequest = window.AppUtils.apiRequest;
  var setButtonLoading = window.AppUtils.setButtonLoading;

  async function loadEmployeeInfo() {
    var employee = await apiRequest("/api/v1/auth/me");
    var nameNode = document.getElementById("employee-name");
    var codeNode = document.getElementById("employee-code");

    if (nameNode) {
      nameNode.textContent = employee.full_name || employee.username;
    }
    if (codeNode) {
      codeNode.textContent = "Сотрудник " + employee.employee_code;
    }

    return employee;
  }

  async function logout() {
    var button = document.getElementById("logout-button");
    try {
      setButtonLoading(button, true, "Выход...");
      await apiRequest("/api/v1/auth/logout", { method: "POST" });
      window.location.href = "/login";
    } catch (error) {
      window.AppUtils.showToast(error.message || "Не удалось выйти", "error");
      setButtonLoading(button, false);
    }
  }

  // === Online/offline indicator ===
  // Используем navigator.onLine как начальное состояние и слушаем события
  // window.online/offline. Тост показываем только на ПЕРЕХОДАХ, не при первой
  // отрисовке, чтобы не спамить пользователя.
  var lastKnownOnline = null;

  function applyNetworkStatus(isOnline, options) {
    var indicator = document.getElementById("network-indicator");
    var label = document.getElementById("network-indicator-label");
    if (indicator) {
      indicator.setAttribute("data-status", isOnline ? "online" : "offline");
      indicator.setAttribute("title", isOnline ? "Сеть доступна" : "Нет сети");
    }
    if (label) {
      label.textContent = isOnline ? "Онлайн" : "Офлайн";
    }

    var shouldToast = options && options.notify;
    if (shouldToast && window.AppUtils && typeof window.AppUtils.showToast === "function") {
      if (isOnline) {
        window.AppUtils.showToast("Сеть восстановлена.", "success");
      } else {
        window.AppUtils.showToast("Нет сети. Данные формы сохраняются локально.", "info");
      }
    }
  }

  function handleNetworkChange(isOnline) {
    if (lastKnownOnline === isOnline) {
      return;
    }
    var isFirstRender = lastKnownOnline === null;
    lastKnownOnline = isOnline;
    applyNetworkStatus(isOnline, { notify: !isFirstRender });
  }

  function setupNetworkIndicator() {
    handleNetworkChange(navigator.onLine !== false);
    window.addEventListener("online", function () {
      handleNetworkChange(true);
    });
    window.addEventListener("offline", function () {
      handleNetworkChange(false);
    });
  }

  // === Pending orders indicator ===
  function pluralizeRuLocal(value, one, few, many) {
    var mod10 = value % 10;
    var mod100 = value % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
    return many;
  }

  function updatePendingIndicator() {
    var node = document.getElementById("pending-indicator");
    var label = document.getElementById("pending-indicator-label");
    if (!node) {
      return;
    }
    var count = 0;
    if (window.PendingOrders && typeof window.PendingOrders.count === "function") {
      try {
        count = window.PendingOrders.count();
      } catch (error) {
        count = 0;
      }
    }
    if (count <= 0) {
      node.classList.add("hidden");
      if (label) label.textContent = "0 ожидают синхронизации";
      return;
    }
    node.classList.remove("hidden");
    if (label) {
      var word = pluralizeRuLocal(count, "ожидает", "ожидают", "ожидают");
      label.textContent = count + " " + word + " синхронизации";
    }
  }

  function setupPendingIndicator() {
    updatePendingIndicator();
    window.addEventListener("online", updatePendingIndicator);
    window.addEventListener("offline", updatePendingIndicator);
    window.addEventListener("storage", function (event) {
      if (!event || !event.key || event.key === "rental:pending-orders") {
        updatePendingIndicator();
      }
    });
    window.addEventListener("rental:pending-orders-changed", updatePendingIndicator);
  }

  async function initHeader() {
    if (typeof window.renderHeader !== "function") {
      return;
    }

    window.renderHeader();

    setupNetworkIndicator();
    setupPendingIndicator();

    var logoutButton = document.getElementById("logout-button");
    if (logoutButton) {
      logoutButton.addEventListener("click", logout);
    }

    var hamburger = document.getElementById("nav-hamburger");
    var nav = document.querySelector(".nav-links");

    if (hamburger && nav) {
      function setNavOpen(open) {
        nav.classList.toggle("is-open", open);
        hamburger.setAttribute("aria-expanded", String(open));
        var iconMenu = hamburger.querySelector(".icon-hamburger");
        var iconClose = hamburger.querySelector(".icon-close-menu");
        if (iconMenu) iconMenu.style.display = open ? "none" : "";
        if (iconClose) iconClose.style.display = open ? "" : "none";
      }

      hamburger.addEventListener("click", function () {
        setNavOpen(!nav.classList.contains("is-open"));
      });

      nav.addEventListener("click", function (e) {
        if (e.target.closest(".nav-link")) setNavOpen(false);
      });

      document.addEventListener("click", function (e) {
        if (!e.target.closest(".app-header-bar") && nav.classList.contains("is-open")) {
          setNavOpen(false);
        }
      });
    }

    try {
      await loadEmployeeInfo();
    } catch (error) {
      if (error.status !== 401) {
        window.AppUtils.showToast(error.message || "Не удалось загрузить профиль", "error");
      }
    }
  }

  document.addEventListener("DOMContentLoaded", initHeader);

  window.AppHeader = {
    loadEmployeeInfo: loadEmployeeInfo,
    logout: logout,
  };
})();
