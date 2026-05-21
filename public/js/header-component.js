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
            '<div class="pending-indicator hidden" id="pending-indicator" title="Локальные заказы ожидают синхронизации">' +
              '<iconify-icon class="pending-indicator-icon" icon="solar:hourglass-linear" aria-hidden="true"></iconify-icon>' +
              '<span class="pending-indicator-label" id="pending-indicator-label">0 ожидают синхронизации</span>' +
            '</div>' +
            '<div class="network-indicator" id="network-indicator" data-status="online" title="Состояние сети">' +
              '<span class="network-indicator-dot" aria-hidden="true"></span>' +
              '<span class="network-indicator-label" id="network-indicator-label">Онлайн</span>' +
            '</div>' +
            '<div class="employee-badge">' +
              '<span class="employee-name" id="employee-name">Загрузка...</span>' +
              '<span class="employee-code" id="employee-code">Проверка сессии</span>' +
            '</div>' +
            '<button type="button" class="btn btn-secondary app-header-logout" id="logout-button">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>' +
                '<polyline points="16 17 21 12 16 7"/>' +
                '<line x1="21" y1="12" x2="9" y2="12"/>' +
              '</svg>' +
              '<span>Выйти</span>' +
            '</button>' +
            '<button type="button" class="nav-hamburger" id="nav-hamburger" aria-label="Открыть меню" aria-expanded="false">' +
              '<svg class="icon-hamburger" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
                '<line x1="3" y1="6" x2="21" y2="6"/>' +
                '<line x1="3" y1="12" x2="21" y2="12"/>' +
                '<line x1="3" y1="18" x2="21" y2="18"/>' +
              '</svg>' +
              '<svg class="icon-close-menu" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="display:none">' +
                '<line x1="18" y1="6" x2="6" y2="18"/>' +
                '<line x1="6" y1="6" x2="18" y2="18"/>' +
              '</svg>' +
            '</button>' +
          '</div>' +

        '</div>' +
      '</header>';
  }

  window.renderHeader = renderHeader;
})();
