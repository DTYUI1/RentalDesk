(function () {
  var utils = window.AppUtils;
  var state = {
    equipment: [],
  };
  var nodes = {};

  function cacheNodes() {
    nodes.tableBody = document.getElementById("equipment-table-body");
    nodes.form = document.getElementById("equipment-create-form");
  }

  async function loadEquipment() {
    nodes.tableBody.innerHTML =
      '<tr><td colspan="6"><div class="loading-state">Загружаем оборудование</div></td></tr>';
    state.equipment = await utils.apiRequest("/api/v1/equipment");
    renderEquipment();
  }

  function renderEquipment() {
    if (!state.equipment.length) {
      nodes.tableBody.innerHTML =
        '<tr><td colspan="6"><div class="empty-state">Справочник оборудования пока пуст.</div></td></tr>';
      return;
    }

    nodes.tableBody.innerHTML = state.equipment
      .map(function (item) {
        return (
          "<tr>" +
          "<td><strong>" +
          utils.escapeHtml(item.name) +
          "</strong></td>" +
          "<td>" +
          utils.escapeHtml(item.inventory_no) +
          "</td>" +
          "<td>" +
          utils.formatCurrency(item.price_per_day) +
          "</td>" +
          "<td>" +
          utils.formatCurrency(item.price_per_hour) +
          "</td>" +
          "<td>" +
          utils.renderStatusBadge(item.status) +
          "</td>" +
          "<td>" +
          utils.escapeHtml(item.description || "—") +
          "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  async function handleCreate(event) {
    event.preventDefault();

    var form = event.currentTarget;
    var submitButton = form.querySelector('button[type="submit"]');
    var formData = new FormData(form);
    var payload = {
      name: String(formData.get("name") || "").trim(),
      inventory_no: String(formData.get("inventory_no") || "").trim(),
      description: String(formData.get("description") || "").trim(),
      price_per_day: Number(formData.get("price_per_day") || 0),
      price_per_hour: Number(formData.get("price_per_hour") || 0),
    };

    if (!payload.name || !payload.inventory_no) {
      utils.showToast("Название и инвентарный номер обязательны", "error");
      return;
    }

    try {
      utils.setButtonLoading(submitButton, true, "Сохранение...");
      await utils.apiRequest("/api/v1/equipment", {
        method: "POST",
        body: payload,
      });
      form.reset();
      await loadEquipment();
      utils.showToast("Оборудование добавлено", "success");
    } catch (error) {
      utils.showToast(error.message || "Не удалось добавить оборудование", "error");
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  }

  function init() {
    cacheNodes();
    nodes.form.addEventListener("submit", handleCreate);
    loadEquipment().catch(function (error) {
      nodes.tableBody.innerHTML =
        '<tr><td colspan="6"><div class="error-state">' +
        utils.escapeHtml(error.message || "Не удалось загрузить оборудование") +
        "</div></td></tr>";
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
