(function () {
  var utils = window.AppUtils;

  var MANUAL_STATUSES = ["в наличии", "на ремонте", "списана"];

  // === State ===
  var state = {
    equipment: [],
  };
  var nodes = {};

  function cacheNodes() {
    nodes.tableBody = document.getElementById("equipment-table-body");
    nodes.form = document.getElementById("equipment-create-form");
  }

  // === API ===
  async function fetchEquipment() {
    return utils.apiRequest("/api/v1/equipment");
  }

  async function createEquipment(payload) {
    return utils.apiRequest("/api/v1/equipment", { method: "POST", body: payload });
  }

  async function patchEquipmentStatus(id, nextStatus) {
    return utils.apiRequest("/api/v1/equipment/" + encodeURIComponent(id) + "/status", {
      method: "PATCH",
      body: { status: nextStatus },
    });
  }

  // === UI ===
  function buildStatusSelect(item) {
    var select = document.createElement("select");
    select.className = "select-shell";
    select.dataset.equipmentId = String(item.id);

    var isRented = item.status === "сдана";

    var options = MANUAL_STATUSES.slice();
    if (isRented && options.indexOf("сдана") === -1) {
      options.unshift("сдана");
    }

    options.forEach(function (statusValue) {
      var option = document.createElement("option");
      option.value = statusValue;
      option.textContent = statusValue;
      if (statusValue === item.status) {
        option.selected = true;
      }
      select.appendChild(option);
    });

    select.disabled = isRented;
    if (isRented) {
      select.title = "Статус «сдана» снимается только после возврата заказа";
    }

    return select;
  }

  function buildCell(textValue) {
    var td = document.createElement("td");
    td.textContent = textValue == null || textValue === "" ? "—" : String(textValue);
    return td;
  }

  function buildStatusCell(status) {
    var td = document.createElement("td");
    td.innerHTML = utils.renderStatusBadge(status);
    return td;
  }

  function buildEquipmentRow(item) {
    var tr = document.createElement("tr");
    tr.id = "equipment-row-" + item.id;

    var nameCell = document.createElement("td");
    var strong = document.createElement("strong");
    strong.textContent = item.name || "";
    nameCell.appendChild(strong);
    tr.appendChild(nameCell);

    tr.appendChild(buildCell(item.inventory_no));

    var priceDayCell = document.createElement("td");
    priceDayCell.textContent = utils.formatCurrency(item.price_per_day);
    tr.appendChild(priceDayCell);

    var priceHourCell = document.createElement("td");
    priceHourCell.textContent = utils.formatCurrency(item.price_per_hour);
    tr.appendChild(priceHourCell);

    tr.appendChild(buildStatusCell(item.status));
    tr.appendChild(buildCell(item.description));

    var actionCell = document.createElement("td");
    actionCell.appendChild(buildStatusSelect(item));
    tr.appendChild(actionCell);

    return tr;
  }

  function renderEquipment() {
    if (!state.equipment.length) {
      nodes.tableBody.innerHTML =
        '<tr><td colspan="7"><div class="empty-state">Справочник оборудования пока пуст.</div></td></tr>';
      return;
    }

    var fragment = document.createDocumentFragment();
    state.equipment.forEach(function (item) {
      fragment.appendChild(buildEquipmentRow(item));
    });
    nodes.tableBody.replaceChildren(fragment);
  }

  function replaceEquipmentRow(updated) {
    var index = state.equipment.findIndex(function (item) {
      return item.id === updated.id;
    });
    if (index === -1) {
      return;
    }
    state.equipment[index] = updated;

    var existing = document.getElementById("equipment-row-" + updated.id);
    if (existing) {
      existing.replaceWith(buildEquipmentRow(updated));
    }
  }

  // === Handlers ===
  async function handleStatusChange(select) {
    var equipmentId = Number(select.dataset.equipmentId);
    var currentItem = state.equipment.find(function (item) {
      return item.id === equipmentId;
    });
    if (!currentItem) {
      return;
    }

    var nextStatus = select.value;
    if (nextStatus === currentItem.status) {
      return;
    }

    var previousStatus = currentItem.status;
    select.disabled = true;

    try {
      var updated = await patchEquipmentStatus(equipmentId, nextStatus);
      replaceEquipmentRow(updated);
      utils.showToast("Статус обновлён: " + updated.status, "success");
    } catch (error) {
      select.value = previousStatus;
      select.disabled = false;
      utils.showToast(error.message || "Не удалось изменить статус", "error");
    }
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
      await createEquipment(payload);
      form.reset();
      await loadEquipment();
      utils.showToast("Оборудование добавлено", "success");
    } catch (error) {
      utils.showToast(error.message || "Не удалось добавить оборудование", "error");
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  }

  async function loadEquipment() {
    nodes.tableBody.innerHTML =
      '<tr><td colspan="7"><div class="loading-state">Загружаем оборудование</div></td></tr>';
    state.equipment = await fetchEquipment();
    renderEquipment();
  }

  // === Init ===
  function bindEvents() {
    nodes.form.addEventListener("submit", handleCreate);
    nodes.tableBody.addEventListener("change", function (event) {
      var select = event.target.closest("select[data-equipment-id]");
      if (select) {
        handleStatusChange(select);
      }
    });
  }

  function init() {
    cacheNodes();
    bindEvents();
    loadEquipment().catch(function (error) {
      nodes.tableBody.innerHTML =
        '<tr><td colspan="7"><div class="error-state">' +
        utils.escapeHtml(error.message || "Не удалось загрузить оборудование") +
        "</div></td></tr>";
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
