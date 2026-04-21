(function () {
  var utils = window.AppUtils;
  var state = {
    filter: "active",
    orders: [],
  };
  var nodes = {};

  function cacheNodes() {
    nodes.list = document.getElementById("orders-list");
    nodes.filters = document.querySelectorAll("[data-order-filter]");
  }

  async function loadOrders() {
    nodes.list.innerHTML = '<div class="loading-state">Загружаем заказы</div>';
    state.orders = await utils.apiRequest("/api/v1/orders?status=" + encodeURIComponent(state.filter));
    renderOrders();
  }

  function renderOrders() {
    if (!state.orders.length) {
      nodes.list.innerHTML = '<div class="empty-state">По выбранному фильтру заказов пока нет.</div>';
      return;
    }

    nodes.list.innerHTML = state.orders
      .map(function (order) {
        var returnButton =
          order.status === "активен"
            ? '<button class="btn btn-danger" data-return-order="' +
              order.order_number +
              '">Оформить возврат</button>'
            : "";

        return (
          '<article class="order-card" id="order-card-' +
          order.order_number +
          '">' +
          '<div class="order-topline">' +
          "<div>" +
          '<p class="hero-kicker">Заказ #' +
          order.order_number +
          "</p>" +
          '<h2 class="order-title">' +
          utils.escapeHtml(order.client_name) +
          "</h2>" +
          '<p class="section-caption">' +
          utils.escapeHtml(order.equipment_name) +
          " • " +
          utils.escapeHtml(order.inventory_no) +
          "</p>" +
          "</div>" +
          utils.renderStatusBadge(order.status) +
          "</div>" +
          '<div class="order-meta">' +
          '<div class="summary-tile"><div class="summary-label">Срок</div><div class="summary-value">' +
          utils.formatRentalUnit(order.rental_unit, order.rental_duration) +
          "</div></div>" +
          '<div class="summary-tile"><div class="summary-label">Сумма</div><div class="summary-value">' +
          utils.formatCurrency(order.total_cost) +
          "</div></div>" +
          '<div class="summary-tile"><div class="summary-label">Создан</div><div class="summary-value">' +
          utils.formatDate(order.created_at) +
          "</div></div>" +
          '<div class="summary-tile"><div class="summary-label">Сотрудник</div><div class="summary-value">' +
          utils.escapeHtml(order.employee_name) +
          "</div></div>" +
          "</div>" +
          '<div class="split-actions">' +
          '<button class="btn btn-secondary" data-open-contract="' +
          order.order_number +
          '">Открыть договор</button>' +
          returnButton +
          "</div>" +
          "</article>"
        );
      })
      .join("");
  }

  async function returnOrder(orderNumber, button) {
    try {
      utils.setButtonLoading(button, true, "Возврат...");
      var updatedOrder = await utils.apiRequest("/api/v1/orders/" + orderNumber + "/return", {
        method: "POST",
      });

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

  function updateActiveFilter() {
    nodes.filters.forEach(function (button) {
      button.classList.toggle("is-active", button.dataset.orderFilter === state.filter);
    });
  }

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
