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
        var isActive = currentPath === item.href;
        return (
          '<a class="nav-link' + (isActive ? " is-active" : "") + '" href="' + item.href + '">' +
          '<span class="iconify" data-icon="' + item.icon + '"></span>' +
          "<span>" + item.label + "</span>" +
          "</a>"
        );
      })
      .join("");

    host.innerHTML =
      '<header class="app-header-bar">' +
        '<div class="app-header-inner">' +

          '<div class="app-header-brand">' +
            '<div class="app-header-logo">RD</div>' +
            '<span class="app-header-title">Rental Desk</span>' +
          '</div>' +

          '<nav class="nav-links" aria-label="Основная навигация">' +
            navMarkup +
          '</nav>' +

          '<div class="app-header-actions">' +
            '<div class="employee-badge">' +
              '<span class="employee-name" id="employee-name">Загрузка...</span>' +
              '<span class="employee-code" id="employee-code">Проверка сессии</span>' +
            '</div>' +
            '<button type="button" class="btn btn-secondary app-header-logout" id="logout-button">' +
              '<span class="iconify" data-icon="solar:logout-2-linear"></span>' +
              '<span>Выйти</span>' +
            '</button>' +
          '</div>' +

        '</div>' +
      '</header>';
  }

  window.renderHeader = renderHeader;
})();
