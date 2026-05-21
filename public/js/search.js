(function () {
  var utils = window.AppUtils;

  // === State ===
  var state = {
    order: null,
    scannerTimer: null,
    lastKeyTs: 0,
    burstCount: 0,
  };
  var nodes = {};

  function cacheNodes() {
    nodes.form = document.getElementById("search-form");
    nodes.input = document.getElementById("search-order-number");
    nodes.result = document.getElementById("search-result");
  }

  // === UI ===
  function renderOrder() {
    if (!state.order) {
      nodes.result.innerHTML = '<div class="muted-box">Введите номер заказа или сканируйте штрих-код, чтобы получить карточку заказа.</div>';
      return;
    }

    var returnButton =
      state.order.status === "активен"
        ? '<button class="btn btn-danger" id="return-order-button">Оформить возврат</button>'
        : "";

    // Кнопка договора показывается только когда сервер подтвердил сохранение в БД.
    var contractButton =
      state.order.is_saved_to_db === true
        ? '<button class="btn btn-secondary" id="open-contract-search">Открыть договор</button>'
        : "";

    nodes.result.innerHTML =
      '<article class="order-card">' +
      '<div class="order-topline">' +
      "<div>" +
      '<p class="hero-kicker">Результат поиска</p>' +
      '<h2 class="order-title">Заказ #' +
      state.order.order_number +
      "</h2>" +
      '<p class="section-caption">' +
      utils.escapeHtml(state.order.equipment_name) +
      " • " +
      utils.escapeHtml(state.order.inventory_no) +
      "</p>" +
      "</div>" +
      utils.renderStatusBadge(state.order.status) +
      "</div>" +
      '<div class="summary-grid">' +
      '<div class="summary-tile"><div class="summary-label">Клиент</div><div class="summary-value">' +
      utils.escapeHtml(state.order.client_name) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Паспорт</div><div class="summary-value">' +
      utils.escapeHtml(state.order.client_passport) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Телефон</div><div class="summary-value">' +
      utils.escapeHtml(state.order.client_phone || "—") +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Адрес</div><div class="summary-value">' +
      utils.escapeHtml(state.order.client_address || "—") +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Срок</div><div class="summary-value">' +
      utils.formatRentalUnit(state.order.rental_unit, state.order.rental_duration) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Сумма</div><div class="summary-value">' +
      utils.formatCurrency(state.order.total_cost) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Сотрудник</div><div class="summary-value">' +
      utils.escapeHtml(state.order.employee_name) +
      "</div></div>" +
      "</div>" +
      '<div class="split-actions">' +
      contractButton +
      returnButton +
      "</div>" +
      "</article>";

    var openButton = document.getElementById("open-contract-search");
    if (openButton) {
      openButton.addEventListener("click", function () {
        utils.openContract(state.order.order_number);
      });
    }

    var returnAction = document.getElementById("return-order-button");
    if (returnAction) {
      returnAction.addEventListener("click", function () {
        handleReturn(returnAction);
      });
    }
  }

  // === Handlers ===
  async function submitSearch() {
    var cleaned = utils.digitsOnly(nodes.input.value);
    nodes.input.value = cleaned;

    if (!cleaned) {
      utils.showToast("Введите номер заказа", "error");
      nodes.input.focus();
      return;
    }

    nodes.result.innerHTML = '<div class="loading-state">Ищем заказ</div>';
    try {
      state.order = await utils.apiRequest(
        "/api/v1/orders/search?q=" + encodeURIComponent(cleaned)
      );
      renderOrder();
      utils.showToast("Заказ найден", "success");
    } catch (error) {
      state.order = null;
      nodes.result.innerHTML =
        '<div class="error-state">' + utils.escapeHtml(error.message || "Заказ не найден") + "</div>";
      nodes.input.focus();
      nodes.input.select();
    }
  }

  async function handleReturn(button) {
    try {
      utils.setButtonLoading(button, true, "Возврат...");
      var updated = await utils.apiRequest("/api/v1/orders/" + state.order.order_number + "/return", {
        method: "POST",
      });
      state.order.status = updated.status;
      state.order.returned_at = updated.returned_at;
      renderOrder();
      utils.showToast("Возврат оформлен", "success");
    } catch (error) {
      utils.showToast(error.message || "Не удалось оформить возврат", "error");
      utils.setButtonLoading(button, false);
    }
  }

  function handleFastScannerInput(event) {
    var key = event.key;
    var now = Date.now();

    if (key === "Enter") {
      event.preventDefault();
      window.clearTimeout(state.scannerTimer);
      submitSearch();
      return;
    }

    if (!/^\d$/.test(key)) {
      return;
    }

    if (state.lastKeyTs && now - state.lastKeyTs < 40) {
      state.burstCount += 1;
    } else {
      state.burstCount = 1;
    }
    state.lastKeyTs = now;

    window.clearTimeout(state.scannerTimer);
    if (state.burstCount >= 6) {
      state.scannerTimer = window.setTimeout(function () {
        submitSearch();
      }, 80);
    }
  }

  // === Init ===
  function init() {
    cacheNodes();
    renderOrder();
    nodes.input.focus();
    nodes.form.addEventListener("submit", function (event) {
      event.preventDefault();
      submitSearch();
    });
    nodes.input.addEventListener("input", function () {
      nodes.input.value = utils.digitsOnly(nodes.input.value);
    });
    nodes.input.addEventListener("keydown", handleFastScannerInput);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
