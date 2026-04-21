(function () {
  var utils = window.AppUtils;
  var state = {
    currentClient: null,
    equipment: [],
    selectedEquipment: null,
    createdOrder: null,
  };

  var nodes = {};

  function cacheNodes() {
    nodes.passportForm = document.getElementById("passport-search-form");
    nodes.passportInput = document.getElementById("passport-input");
    nodes.clientPanel = document.getElementById("client-panel");
    nodes.clientCard = document.getElementById("client-card");
    nodes.clientEmpty = document.getElementById("client-empty");
    nodes.clientRegisterWrap = document.getElementById("client-register-wrap");
    nodes.clientRegisterForm = document.getElementById("client-register-form");
    nodes.equipmentSelect = document.getElementById("equipment-select");
    nodes.equipmentInfo = document.getElementById("equipment-info");
    nodes.rentalUnitInputs = document.querySelectorAll('input[name="rental_unit"]');
    nodes.rentalDuration = document.getElementById("rental-duration");
    nodes.previewBox = document.getElementById("cost-preview");
    nodes.submitForm = document.getElementById("order-create-form");
    nodes.resultBox = document.getElementById("order-result");
    nodes.openContractButton = document.getElementById("open-contract-button");
  }

  async function loadEquipment() {
    state.equipment = await utils.apiRequest("/api/v1/equipment?status=available");
    renderEquipmentOptions();
    updateSelectedEquipment();
    renderPreview();
  }

  function renderEquipmentOptions() {
    var currentValue = nodes.equipmentSelect.value;
    var options = ['<option value="">Выберите оборудование</option>'];

    state.equipment.forEach(function (item) {
      options.push(
        '<option value="' +
          item.id +
          '">' +
          utils.escapeHtml(item.name) +
          " • " +
          utils.escapeHtml(item.inventory_no) +
          " • " +
          utils.formatCurrency(item.price_per_day) +
          "/сутки" +
          "</option>"
      );
    });

    nodes.equipmentSelect.innerHTML = options.join("");
    if (currentValue) {
      nodes.equipmentSelect.value = currentValue;
    }
  }

  function renderClient() {
    if (!state.currentClient) {
      nodes.clientCard.innerHTML = "";
      nodes.clientEmpty.classList.remove("hidden");
      return;
    }

    nodes.clientEmpty.classList.add("hidden");
    nodes.clientCard.innerHTML =
      '<div class="info-card">' +
      '<div class="info-line"><span>Клиент</span><strong>' +
      utils.escapeHtml(state.currentClient.full_name) +
      "</strong></div>" +
      '<div class="info-line"><span>Паспорт</span><strong>' +
      utils.escapeHtml(state.currentClient.passport_no) +
      "</strong></div>" +
      '<div class="info-line"><span>Телефон</span><strong>' +
      utils.escapeHtml(state.currentClient.phone || "—") +
      "</strong></div>" +
      '<div class="info-line"><span>Адрес</span><strong>' +
      utils.escapeHtml(state.currentClient.address || "—") +
      "</strong></div>" +
      "</div>";
  }

  function updateSelectedEquipment() {
    var selectedId = Number(nodes.equipmentSelect.value || 0);
    state.selectedEquipment =
      state.equipment.find(function (item) {
        return item.id === selectedId;
      }) || null;

    if (!state.selectedEquipment) {
      nodes.equipmentInfo.innerHTML = '<div class="muted-box">Выберите позицию из доступного оборудования.</div>';
      return;
    }

    nodes.equipmentInfo.innerHTML =
      '<div class="summary-grid">' +
      '<div class="summary-tile"><div class="summary-label">Позиция</div><div class="summary-value">' +
      utils.escapeHtml(state.selectedEquipment.inventory_no) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Цена за сутки</div><div class="summary-value">' +
      utils.formatCurrency(state.selectedEquipment.price_per_day) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Цена за час</div><div class="summary-value">' +
      utils.formatCurrency(state.selectedEquipment.price_per_hour) +
      "</div></div>" +
      "</div>";
  }

  function getSelectedRentalUnit() {
    var checked = document.querySelector('input[name="rental_unit"]:checked');
    return checked ? checked.value : "day";
  }

  function renderPreview() {
    var duration = Number(nodes.rentalDuration.value || 0);
    var unit = getSelectedRentalUnit();

    if (!state.selectedEquipment || duration <= 0) {
      nodes.previewBox.innerHTML = '<div class="muted-box">Укажите оборудование и положительный срок аренды, чтобы увидеть расчёт.</div>';
      return;
    }

    var price = unit === "hour" ? Number(state.selectedEquipment.price_per_hour) : Number(state.selectedEquipment.price_per_day);
    var total = duration * price;

    nodes.previewBox.innerHTML =
      '<div class="summary-grid">' +
      '<div class="summary-tile"><div class="summary-label">Единица</div><div class="summary-value">' +
      (unit === "hour" ? "Часы" : "Сутки") +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Срок</div><div class="summary-value">' +
      utils.formatRentalUnit(unit, duration) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Ставка</div><div class="summary-value">' +
      utils.formatCurrency(price) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Предпросмотр</div><div class="summary-value">' +
      utils.formatCurrency(total) +
      "</div></div>" +
      "</div>";
  }

  function toggleRegistrationForm(show) {
    nodes.clientRegisterWrap.classList.toggle("hidden", !show);
  }

  async function handlePassportSearch(event) {
    event.preventDefault();

    var submitButton = event.currentTarget.querySelector('button[type="submit"]');
    var passport = String(nodes.passportInput.value || "").trim();

    if (!passport) {
      utils.showToast("Введите номер паспорта", "error");
      return;
    }

    try {
      utils.setButtonLoading(submitButton, true, "Поиск...");
      state.currentClient = await utils.apiRequest(
        "/api/v1/clients?passport=" + encodeURIComponent(passport)
      );
      renderClient();
      toggleRegistrationForm(false);
      utils.showToast("Клиент найден", "success");
    } catch (error) {
      if (error.status === 404) {
        state.currentClient = null;
        renderClient();
        toggleRegistrationForm(true);
        document.getElementById("register-passport").value = passport;
        utils.showToast("Клиент не найден, можно зарегистрировать нового", "info");
      } else {
        utils.showToast(error.message || "Не удалось найти клиента", "error");
      }
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  }

  async function handleClientRegister(event) {
    event.preventDefault();

    var form = event.currentTarget;
    var submitButton = form.querySelector('button[type="submit"]');
    var formData = new FormData(form);
    var payload = {
      passport_no: String(formData.get("passport_no") || "").trim(),
      full_name: String(formData.get("full_name") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      address: String(formData.get("address") || "").trim(),
    };

    if (!payload.passport_no || !payload.full_name) {
      utils.showToast("Паспорт и ФИО обязательны", "error");
      return;
    }

    try {
      utils.setButtonLoading(submitButton, true, "Сохранение...");
      state.currentClient = await utils.apiRequest("/api/v1/clients", {
        method: "POST",
        body: payload,
      });
      renderClient();
      toggleRegistrationForm(false);
      form.reset();
      nodes.passportInput.value = state.currentClient.passport_no;
      utils.showToast("Клиент зарегистрирован", "success");
    } catch (error) {
      utils.showToast(error.message || "Не удалось сохранить клиента", "error");
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  }

  async function handleOrderCreate(event) {
    event.preventDefault();

    var submitButton = event.currentTarget.querySelector('button[type="submit"]');
    var rentalDuration = Number(nodes.rentalDuration.value || 0);
    var rentalUnit = getSelectedRentalUnit();

    if (!state.currentClient) {
      utils.showToast("Сначала выберите клиента", "error");
      return;
    }

    if (!state.selectedEquipment) {
      utils.showToast("Выберите оборудование", "error");
      return;
    }

    if (!Number.isInteger(rentalDuration) || rentalDuration <= 0) {
      utils.showToast("Срок аренды должен быть положительным целым числом", "error");
      return;
    }

    try {
      utils.setButtonLoading(submitButton, true, "Оформление...");
      state.createdOrder = await utils.apiRequest("/api/v1/orders", {
        method: "POST",
        body: {
          client_id: state.currentClient.id,
          equipment_id: state.selectedEquipment.id,
          rental_unit: rentalUnit,
          rental_duration: rentalDuration,
        },
      });
      renderOrderResult();
      await loadEquipment();
      nodes.equipmentSelect.value = "";
      updateSelectedEquipment();
      renderPreview();
      utils.showToast("Заказ оформлен", "success");
    } catch (error) {
      utils.showToast(error.message || "Не удалось оформить заказ", "error");
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  }

  function renderOrderResult() {
    if (!state.createdOrder) {
      nodes.resultBox.innerHTML = '<div class="muted-box">После оформления здесь появится номер заказа и ссылка на договор.</div>';
      nodes.openContractButton.classList.add("hidden");
      return;
    }

    nodes.resultBox.innerHTML =
      '<div class="summary-grid">' +
      '<div class="summary-tile"><div class="summary-label">Номер заказа</div><div class="summary-value">#' +
      state.createdOrder.order_number +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Статус</div><div class="summary-value">' +
      utils.escapeHtml(state.createdOrder.status) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Итоговая сумма</div><div class="summary-value">' +
      utils.formatCurrency(state.createdOrder.total_cost) +
      "</div></div>" +
      '<div class="summary-tile"><div class="summary-label">Создан</div><div class="summary-value">' +
      utils.formatDate(state.createdOrder.created_at) +
      "</div></div>" +
      "</div>";
    nodes.openContractButton.classList.remove("hidden");
  }

  function bindEvents() {
    nodes.passportForm.addEventListener("submit", handlePassportSearch);
    nodes.clientRegisterForm.addEventListener("submit", handleClientRegister);
    nodes.submitForm.addEventListener("submit", handleOrderCreate);
    nodes.equipmentSelect.addEventListener("change", function () {
      updateSelectedEquipment();
      renderPreview();
    });
    nodes.rentalDuration.addEventListener("input", renderPreview);
    nodes.rentalUnitInputs.forEach(function (input) {
      input.addEventListener("change", renderPreview);
    });
    nodes.openContractButton.addEventListener("click", function () {
      if (state.createdOrder) {
        utils.openContract(state.createdOrder.order_number);
      }
    });
  }

  async function init() {
    cacheNodes();
    bindEvents();
    renderClient();
    renderOrderResult();

    try {
      await loadEquipment();
    } catch (error) {
      nodes.equipmentInfo.innerHTML =
        '<div class="error-state">' + utils.escapeHtml(error.message || "Не удалось загрузить оборудование") + "</div>";
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
