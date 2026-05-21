(function () {
  var utils = window.AppUtils;

  // === State ===
  var state = {
    filter: "active",
    orders: [],
  };
  var nodes = {};

  function cacheNodes() {
    nodes.list = document.getElementById("orders-list");
    nodes.filters = document.querySelectorAll("[data-order-filter]");
  }

  // === API ===
  async function fetchOrders(filter) {
    return utils.apiRequest("/api/v1/orders?status=" + encodeURIComponent(filter));
  }

  async function postReturn(orderNumber) {
    return utils.apiRequest("/api/v1/orders/" + encodeURIComponent(orderNumber) + "/return", {
      method: "POST",
    });
  }

  // === UI ===
  function buildSummaryTile(label, value) {
    var tile = document.createElement("div");
    tile.className = "summary-tile";

    var labelNode = document.createElement("div");
    labelNode.className = "summary-label";
    labelNode.textContent = label;
    tile.appendChild(labelNode);

    var valueNode = document.createElement("div");
    valueNode.className = "summary-value";
    valueNode.textContent = value == null || value === "" ? "—" : value;
    tile.appendChild(valueNode);

    return tile;
  }

  function buildOrderCard(order) {
    var article = document.createElement("article");
    article.className = "order-card";
    article.id = "order-card-" + order.order_number;

    var topline = document.createElement("div");
    topline.className = "order-topline";

    var headerBox = document.createElement("div");
    var kicker = document.createElement("p");
    kicker.className = "hero-kicker";
    kicker.textContent = "Заказ #" + order.order_number;
    var title = document.createElement("h2");
    title.className = "order-title";
    title.textContent = order.client_name || "";
    var caption = document.createElement("p");
    caption.className = "section-caption";
    caption.textContent = (order.equipment_name || "") + " • " + (order.inventory_no || "");
    headerBox.appendChild(kicker);
    headerBox.appendChild(title);
    headerBox.appendChild(caption);
    topline.appendChild(headerBox);

    var badgeWrapper = document.createElement("div");
    badgeWrapper.innerHTML = utils.renderStatusBadge(order.status);
    topline.appendChild(badgeWrapper.firstChild);

    article.appendChild(topline);

    var meta = document.createElement("div");
    meta.className = "order-meta";
    meta.appendChild(buildSummaryTile("Срок", utils.formatRentalUnit(order.rental_unit, order.rental_duration)));
    meta.appendChild(buildSummaryTile("Сумма", utils.formatCurrency(order.total_cost)));
    meta.appendChild(buildSummaryTile("Создан", utils.formatDate(order.created_at)));
    meta.appendChild(buildSummaryTile("Сотрудник", order.employee_name));
    if (order.status === "возвращён" && order.returned_at) {
      meta.appendChild(buildSummaryTile("Возвращён", utils.formatDate(order.returned_at)));
    }
    article.appendChild(meta);

    var actions = document.createElement("div");
    actions.className = "split-actions";

    // Кнопка договора — только когда сервер подтвердил сохранение в БД.
    if (order.is_saved_to_db === true) {
      var contractButton = document.createElement("button");
      contractButton.className = "btn btn-secondary";
      contractButton.type = "button";
      contractButton.dataset.openContract = String(order.order_number);
      contractButton.textContent = "Открыть договор";
      actions.appendChild(contractButton);
    }

    if (order.status === "активен") {
      var returnButton = document.createElement("button");
      returnButton.className = "btn btn-danger";
      returnButton.type = "button";
      returnButton.dataset.returnOrder = String(order.order_number);
      returnButton.textContent = "Оформить возврат";
      actions.appendChild(returnButton);
    }

    article.appendChild(actions);
    return article;
  }

  function renderOrders() {
    if (!state.orders.length) {
      nodes.list.innerHTML = '<div class="empty-state">По выбранному фильтру заказов пока нет.</div>';
      return;
    }

    var fragment = document.createDocumentFragment();
    state.orders.forEach(function (order) {
      fragment.appendChild(buildOrderCard(order));
    });
    nodes.list.replaceChildren(fragment);
  }

  function updateActiveFilter() {
    nodes.filters.forEach(function (button) {
      button.classList.toggle("is-active", button.dataset.orderFilter === state.filter);
    });
  }

  async function loadOrders() {
    nodes.list.innerHTML = '<div class="loading-state">Загружаем заказы</div>';
    state.orders = await fetchOrders(state.filter);
    renderOrders();
  }

  // === Handlers ===
  async function returnOrder(orderNumber, button) {
    try {
      utils.setButtonLoading(button, true, "Возврат...");
      var updatedOrder = await postReturn(orderNumber);

      if (state.filter === "active") {
        state.orders = state.orders.filter(function (item) {
          return item.order_number !== orderNumber;
        });
      } else {
        state.orders = state.orders.map(function (item) {
          if (item.order_number === orderNumber) {
            item.status = updatedOrder.status;
            item.returned_at = updatedOrder.returned_at;
          }
          return item;
        });
      }

      renderOrders();
      utils.showToast("Возврат оформлен", "success");
    } catch (error) {
      utils.showToast(error.message || "Не удалось оформить возврат", "error");
      utils.setButtonLoading(button, false);
    }
  }

  // === Init ===
  function bindEvents() {
    nodes.filters.forEach(function (button) {
      button.addEventListener("click", async function () {
        state.filter = button.dataset.orderFilter;
        updateActiveFilter();
        try {
          await loadOrders();
        } catch (error) {
          nodes.list.innerHTML =
            '<div class="error-state">' + utils.escapeHtml(error.message || "Не удалось загрузить список заказов") + "</div>";
        }
      });
    });

    nodes.list.addEventListener("click", function (event) {
      var contractButton = event.target.closest("[data-open-contract]");
      if (contractButton) {
        utils.openContract(contractButton.dataset.openContract);
        return;
      }

      var returnButton = event.target.closest("[data-return-order]");
      if (returnButton) {
        returnOrder(Number(returnButton.dataset.returnOrder), returnButton);
      }
    });
  }

  async function init() {
    cacheNodes();
    bindEvents();
    updateActiveFilter();
    try {
      await loadOrders();
    } catch (error) {
      nodes.list.innerHTML =
        '<div class="error-state">' + utils.escapeHtml(error.message || "Не удалось загрузить список заказов") + "</div>";
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
