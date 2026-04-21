(function () {
  var navItems = [
    { href: "/", label: "Оформить аренду", icon: "solar:home-2-linear" },
    { href: "/orders", label: "Заказы", icon: "solar:bill-list-linear" },
    { href: "/equipment", label: "Оборудование", icon: "solar:box-linear" },
    { href: "/search", label: "Поиск по номеру", icon: "solar:magnifer-linear" },
  ];

  function normalizePath(pathname) {
    if (!pathname || pathname === "/index.html") {
      return "/";
    }
    return pathname.replace(/\.html$/, "");
  }

  function renderHeader() {
    var host = document.getElementById("app-header");
    if (!host) {
      return;
    }

    var currentPath = normalizePath(window.location.pathname);
    var navMarkup = navItems
      .map(function (item) {
        var activeClass = currentPath === item.href ? "is-active" : "";
        return (
          '<a class="nav-link ' +
          activeClass +
          '" href="' +
          item.href +
          '">' +
          '<span class="iconify" data-icon="' +
          item.icon +
          '"></span>' +
          "<span>" +
          item.label +
          "</span>" +
          "</a>"
        );
      })
      .join("");

    host.innerHTML =
      '<div class="app-shell">' +
      '<div class="topbar glass-panel">' +
      '<div class="topbar-inner">' +
      '<div class="brand-lockup">' +
      '<div class="brand-mark"><span class="iconify" data-icon="solar:case-round-linear"></span></div>' +
      "<div>" +
      '<p class="brand-title">Rental Desk</p>' +
      '<p class="brand-subtitle">MVP для оформления и возврата оборудования</p>' +
      "</div>" +
      "</div>" +
      '<nav class="nav-links" aria-label="Основная навигация">' +
      navMarkup +
      "</nav>" +
      '<div class="split-actions">' +
      '<div class="employee-badge">' +
      '<span class="employee-name" id="employee-name">Загрузка профиля...</span>' +
      '<span class="employee-code" id="employee-code">Проверка сессии</span>' +
      "</div>" +
      '<button type="button" class="btn btn-secondary" id="logout-button">' +
      '<span class="iconify" data-icon="solar:logout-2-linear"></span>' +
      "<span>Выйти</span>" +
      "</button>" +
      "</div>" +
      "</div>" +
      "</div>" +
      "</div>";
  }

  window.renderHeader = renderHeader;
})();
