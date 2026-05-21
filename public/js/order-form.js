(function () {
  var utils = window.AppUtils;
  var draftStore = window.DraftStore;
  var pendingOrders = window.PendingOrders || null;
  var ORDER_DRAFT_KEY = (draftStore && draftStore.KEYS && draftStore.KEYS.ORDER_FORM) || "rental:draft:order-form";
  var CLIENT_DRAFT_KEY = (draftStore && draftStore.KEYS && draftStore.KEYS.CLIENT_REGISTER) || "rental:draft:client-register";
  var EQUIPMENT_CACHE_KEY = "rental:cache:equipment";
  var CLIENTS_CACHE_KEY = "rental:cache:clients";
  var CLIENTS_CACHE_LIMIT = 10;

  // === State ===
  var state = {
    currentClient: null,
    equipment: [],
    selectedEquipment: null,
    createdOrder: null,
  };

  var nodes = {};
  var orderDraftTimer = null;
  var clientDraftTimer = null;

  function cacheNodes() {
    nodes.passportForm = document.getElementById("passport-search-form");
    nodes.passportInput = document.getElementById("passport-input");
    nodes.clientPanel = document.getElementById("client-panel");
    nodes.clientCard = document.getElementById("client-card");
    nodes.clientEmpty = document.getElementById("client-empty");
    nodes.clientRegisterWrap = document.getElementById("client-register-wrap");
    nodes.clientRegisterForm = document.getElementById("client-register-form");
    nodes.registerFullName = document.getElementById("register-full-name");
    nodes.registerPassport = document.getElementById("register-passport");
    nodes.registerPhone = document.getElementById("register-phone");
    nodes.registerAddress = document.getElementById("register-address");
    nodes.equipmentSelect = document.getElementById("equipment-select");
    nodes.equipmentInfo = document.getElementById("equipment-info");
    nodes.rentalUnitInputs = document.querySelectorAll('input[name="rental_unit"]');
    nodes.rentalDuration = document.getElementById("rental-duration");
    nodes.previewBox = document.getElementById("cost-preview");
    nodes.submitForm = document.getElementById("order-create-form");
    nodes.resultBox = document.getElementById("order-result");
    nodes.openContractButton = document.getElementById("open-contract-button");
  }

  // === API ===
  async function fetchAvailableEquipment() {
    return utils.apiRequest("/api/v1/equipment?status=available");
  }

  async function findClientByPassport(passport) {
    return utils.apiRequest("/api/v1/clients?passport=" + encodeURIComponent(passport));
  }

  async function registerClient(payload) {
    return utils.apiRequest("/api/v1/clients", { method: "POST", body: payload });
  }

  async function createOrder(payload) {
    return utils.apiRequest("/api/v1/orders", { method: "POST", body: payload });
  }

  // === UI ===
  function buildEquipmentOption(item) {
    var option = document.createElement("option");
    option.value = String(item.id);
    option.textContent =
      item.name +
      " • " +
      item.inventory_no +
      " • " +
      utils.formatCurrency(item.price_per_day) +
      "/сутки";
    return option;
  }

  function renderEquipmentOptions() {
    var currentValue = nodes.equipmentSelect.value;
    var fragment = document.createDocumentFragment();

    var placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Выберите оборудование";
    fragment.appendChild(placeholder);

    state.equipment.forEach(function (item) {
      fragment.appendChild(buildEquipmentOption(item));
    });

    nodes.equipmentSelect.replaceChildren(fragment);
    if (currentValue) {
      nodes.equipmentSelect.value = currentValue;
    }
  }

  function renderClient() {
    if (!state.currentClient) {
      nodes.clientCard.replaceChildren();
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

  function setSelectedRentalUnit(value) {
    if (!value) {
      return;
    }
    nodes.rentalUnitInputs.forEach(function (input) {
      input.checked = input.value === value;
    });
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
    if (show && nodes.registerFullName) {
      nodes.registerFullName.focus();
    }
  }

  function renderOrderResult() {
    if (!state.createdOrder) {
      nodes.resultBox.innerHTML = '<div class="muted-box">После оформления здесь появится номер заказа и ссылка на договор.</div>';
      nodes.openContractButton.classList.add("hidden");
      return;
    }

    // Локальный (pending) заказ: нет реального order_number с сервера.
    if (state.createdOrder.is_local) {
      var shortId = String(state.createdOrder.client_order_id || "").slice(0, 8);
      nodes.resultBox.innerHTML =
        '<div class="pending-order-card">' +
        '<div class="pending-order-card__title">Локальный заказ ожидает синхронизации</div>' +
        '<div class="pending-order-card__body">Заказ сохранён локально (id <code>' +
        utils.escapeHtml(shortId) +
        "</code>). Синхронизация при восстановлении сети. Печать договора недоступна.</div>" +
        "</div>";
      nodes.openContractButton.classList.add("hidden");
      return;
    }

    nodes.resultBox.innerHTML =
      '<div class="summary-grid">' +
      '<div class="summary-tile"><div class="summary-label">Номер заказа</div><div class="summary-value">#' +
      utils.escapeHtml(state.createdOrder.order_number) +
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

    // Печать доступна только при ВСЕХ условиях:
    //  * сервер вернул реальный order_number,
    //  * сервер подтвердил сохранение в БД (is_saved_to_db === true),
    //  * сейчас есть сеть (без неё /contract в новой вкладке всё равно не откроется).
    var isSaved = state.createdOrder.is_saved_to_db === true;
    var hasNumber = Boolean(state.createdOrder.order_number);
    var canOpenContract = hasNumber && isSaved && navigator.onLine !== false;
    nodes.openContractButton.classList.toggle("hidden", !canOpenContract);
  }

  // === Draft store integration ===
  function isNetworkError(error) {
    if (!error) {
      return false;
    }
    if (error instanceof TypeError) {
      return true; // fetch бросает TypeError на сетевой сбой
    }
    if (error.status === 0) {
      return true;
    }
    return false;
  }

  function buildOrderDraftSnapshot() {
    return {
      passport: nodes.passportInput ? nodes.passportInput.value : "",
      currentClient: state.currentClient,
      selectedEquipmentId: state.selectedEquipment ? state.selectedEquipment.id : null,
      rental_unit: getSelectedRentalUnit(),
      rental_duration: Number(nodes.rentalDuration && nodes.rentalDuration.value || 0),
    };
  }

  function scheduleOrderDraftSave() {
    if (!draftStore) {
      return;
    }
    if (orderDraftTimer) {
      clearTimeout(orderDraftTimer);
    }
    orderDraftTimer = setTimeout(function () {
      orderDraftTimer = null;
      draftStore.save(ORDER_DRAFT_KEY, buildOrderDraftSnapshot());
    }, 250);
  }

  function buildClientDraftSnapshot() {
    return {
      passport_no: nodes.registerPassport ? nodes.registerPassport.value : "",
      full_name: nodes.registerFullName ? nodes.registerFullName.value : "",
      phone: nodes.registerPhone ? nodes.registerPhone.value : "",
      address: nodes.registerAddress ? nodes.registerAddress.value : "",
    };
  }

  function isClientDraftEmpty(snapshot) {
    if (!snapshot) {
      return true;
    }
    return !(snapshot.passport_no || snapshot.full_name || snapshot.phone || snapshot.address);
  }

  function scheduleClientDraftSave() {
    if (!draftStore) {
      return;
    }
    if (clientDraftTimer) {
      clearTimeout(clientDraftTimer);
    }
    clientDraftTimer = setTimeout(function () {
      clientDraftTimer = null;
      var snapshot = buildClientDraftSnapshot();
      if (isClientDraftEmpty(snapshot)) {
        draftStore.clear(CLIENT_DRAFT_KEY);
      } else {
        draftStore.save(CLIENT_DRAFT_KEY, snapshot);
      }
    }, 250);
  }

  function restoreClientDraft() {
    if (!draftStore) {
      return;
    }
    var draft = draftStore.load(CLIENT_DRAFT_KEY);
    if (!draft || isClientDraftEmpty(draft)) {
      return;
    }

    if (nodes.registerPassport) nodes.registerPassport.value = draft.passport_no || "";
    if (nodes.registerFullName) nodes.registerFullName.value = draft.full_name || "";
    if (nodes.registerPhone) nodes.registerPhone.value = draft.phone || "";
    if (nodes.registerAddress) nodes.registerAddress.value = draft.address || "";

    toggleRegistrationForm(true);
  }

  function restoreOrderDraft() {
    if (!draftStore) {
      return false;
    }
    var draft = draftStore.load(ORDER_DRAFT_KEY);
    if (!draft) {
      return false;
    }

    var anyRestored = false;

    if (nodes.passportInput && typeof draft.passport === "string" && draft.passport) {
      nodes.passportInput.value = draft.passport;
      anyRestored = true;
    }

    if (draft.currentClient && typeof draft.currentClient === "object") {
      state.currentClient = draft.currentClient;
      renderClient();
      anyRestored = true;
    }

    if (draft.rental_unit) {
      setSelectedRentalUnit(draft.rental_unit);
      anyRestored = true;
    }

    if (nodes.rentalDuration && Number(draft.rental_duration) > 0) {
      nodes.rentalDuration.value = String(draft.rental_duration);
      anyRestored = true;
    }

    // Восстановление выбранного оборудования делаем после loadEquipment(),
    // потому что список ещё не загружен. Передаём selectedEquipmentId дальше.
    return {
      restored: anyRestored,
      selectedEquipmentId: draft.selectedEquipmentId || null,
    };
  }

  function applyEquipmentFromDraft(selectedEquipmentId) {
    if (!selectedEquipmentId) {
      return false;
    }
    var exists = state.equipment.some(function (item) {
      return item.id === Number(selectedEquipmentId);
    });
    if (!exists) {
      return false;
    }
    nodes.equipmentSelect.value = String(selectedEquipmentId);
    updateSelectedEquipment();
    return true;
  }

  // === Handlers ===
  function formatSnapshotTime(iso) {
    if (!iso) {
      return "—";
    }
    var date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return "—";
    }
    var hh = String(date.getHours()).padStart(2, "0");
    var mm = String(date.getMinutes()).padStart(2, "0");
    return hh + ":" + mm;
  }

  function readEquipmentCache() {
    if (!draftStore) {
      return null;
    }
    var envelope = null;
    try {
      var storage = window.localStorage;
      var raw = storage ? storage.getItem(EQUIPMENT_CACHE_KEY) : null;
      if (raw) {
        envelope = JSON.parse(raw);
      }
    } catch (error) {
      envelope = null;
    }

    var data = draftStore.load(EQUIPMENT_CACHE_KEY);
    if (!data) {
      return null;
    }
    var savedAt = envelope && envelope.savedAt ? envelope.savedAt : null;
    return { items: Array.isArray(data) ? data : (data.items || []), savedAt: savedAt };
  }

  function writeEquipmentCache(items) {
    if (!draftStore || !Array.isArray(items)) {
      return;
    }
    // Сохраняем массив целиком; обёртка добавит savedAt автоматически.
    draftStore.save(EQUIPMENT_CACHE_KEY, items);
  }

  function normalizePassport(value) {
    return String(value == null ? "" : value).trim();
  }

  function readClientsCache() {
    if (!draftStore) {
      return null;
    }
    var envelope = null;
    try {
      var storage = window.localStorage;
      var raw = storage ? storage.getItem(CLIENTS_CACHE_KEY) : null;
      if (raw) {
        envelope = JSON.parse(raw);
      }
    } catch (error) {
      envelope = null;
    }

    var data = draftStore.load(CLIENTS_CACHE_KEY);
    if (!data) {
      return null;
    }
    var items = Array.isArray(data) ? data : (data.items || []);
    var savedAt = envelope && envelope.savedAt ? envelope.savedAt : null;
    return { items: items, savedAt: savedAt };
  }

  function writeClientsCache(items) {
    if (!draftStore || !Array.isArray(items)) {
      return;
    }
    var trimmed = items.slice(0, CLIENTS_CACHE_LIMIT);
    draftStore.save(CLIENTS_CACHE_KEY, trimmed);
  }

  function findClientInCache(passport) {
    var needle = normalizePassport(passport);
    if (!needle) {
      return null;
    }
    var cached = readClientsCache();
    if (!cached || !Array.isArray(cached.items)) {
      return null;
    }
    for (var i = 0; i < cached.items.length; i += 1) {
      var item = cached.items[i];
      if (item && normalizePassport(item.passport_no) === needle) {
        return item;
      }
    }
    return null;
  }

  function bumpClientInCache(client) {
    if (!client || !client.passport_no) {
      return;
    }
    var key = normalizePassport(client.passport_no);
    if (!key) {
      return;
    }
    var cached = readClientsCache();
    var items = (cached && Array.isArray(cached.items)) ? cached.items.slice() : [];
    items = items.filter(function (item) {
      return item && normalizePassport(item.passport_no) !== key;
    });
    items.unshift(client);
    if (items.length > CLIENTS_CACHE_LIMIT) {
      items = items.slice(0, CLIENTS_CACHE_LIMIT);
    }
    writeClientsCache(items);
  }

  async function loadRecentClients() {
    if (navigator.onLine === false) {
      return;
    }
    try {
      var items = await utils.apiRequest("/api/v1/clients/recent?limit=" + CLIENTS_CACHE_LIMIT);
      if (Array.isArray(items)) {
        writeClientsCache(items);
      }
    } catch (error) {
      // Кэш — вспомогательный, не блокируем загрузку страницы.
    }
  }

  async function loadEquipment() {
    var shouldTryNetwork = navigator.onLine !== false;
    var networkError = null;
    var fetched = null;

    if (shouldTryNetwork) {
      try {
        fetched = await fetchAvailableEquipment();
      } catch (error) {
        networkError = error;
        if (!isNetworkError(error)) {
          throw error;
        }
      }
    }

    if (fetched && Array.isArray(fetched)) {
      state.equipment = fetched;
      writeEquipmentCache(fetched);
      renderEquipmentOptions();
      updateSelectedEquipment();
      renderPreview();
      return;
    }

    // Сеть отсутствует или вызов сетево упал — пробуем кэш.
    var cached = readEquipmentCache();
    if (cached && Array.isArray(cached.items) && cached.items.length) {
      state.equipment = cached.items;
      renderEquipmentOptions();
      updateSelectedEquipment();
      renderPreview();
      var when = formatSnapshotTime(cached.savedAt);
      utils.showToast("Оборудование загружено из кэша (снимок от " + when + ")", "info");
      return;
    }

    if (networkError) {
      utils.showToast("Нет сети и нет локального кэша оборудования", "error");
      throw networkError;
    }
    if (!shouldTryNetwork) {
      utils.showToast("Нет сети и нет локального кэша оборудования", "error");
      var offlineError = new Error("offline");
      offlineError.status = 0;
      throw offlineError;
    }

    // Сеть вернула пустой массив онлайн — это валидно, просто список пуст.
    state.equipment = [];
    renderEquipmentOptions();
    updateSelectedEquipment();
    renderPreview();
  }

  function applyOfflinePassportLookup(passport) {
    // Поиск в офлайн-кэше из 10 последних клиентов.
    // Hit  → выставляем state.currentClient, прячем форму регистрации.
    // Miss → открываем форму регистрации с подставленным паспортом.
    var cached = readClientsCache();
    var match = findClientInCache(passport);
    if (match) {
      state.currentClient = match;
      renderClient();
      toggleRegistrationForm(false);
      scheduleOrderDraftSave();
      var when = cached && cached.savedAt ? formatSnapshotTime(cached.savedAt) : "—";
      utils.showToast("Клиент найден офлайн (снимок от " + when + ")", "info");
      return;
    }
    state.currentClient = null;
    renderClient();
    nodes.registerPassport.value = passport;
    toggleRegistrationForm(true);
    scheduleOrderDraftSave();
    scheduleClientDraftSave();
    utils.showToast("Клиент не найден офлайн — можно зарегистрировать нового", "info");
  }

  async function handlePassportSearch(event) {
    event.preventDefault();

    var submitButton = event.currentTarget.querySelector('button[type="submit"]');
    var passport = String(nodes.passportInput.value || "").trim();

    if (!passport) {
      utils.showToast("Введите номер паспорта", "error");
      return;
    }

    // Офлайн-ветка: сеть не дёргаем, ищем в локальном кэше.
    if (navigator.onLine === false) {
      applyOfflinePassportLookup(passport);
      return;
    }

    try {
      utils.setButtonLoading(submitButton, true, "Поиск...");
      state.currentClient = await findClientByPassport(passport);
      renderClient();
      toggleRegistrationForm(false);
      bumpClientInCache(state.currentClient);
      scheduleOrderDraftSave();
      utils.showToast("Клиент найден", "success");
    } catch (error) {
      if (error.status === 404) {
        state.currentClient = null;
        renderClient();
        nodes.registerPassport.value = passport;
        toggleRegistrationForm(true);
        scheduleOrderDraftSave();
        scheduleClientDraftSave();
        utils.showToast("Клиент не найден, можно зарегистрировать нового", "info");
      } else if (isNetworkError(error)) {
        // Сеть отвалилась во время онлайн-поиска — деградируем в офлайн-кэш.
        applyOfflinePassportLookup(passport);
      } else {
        utils.showToast(error.message || "Не удалось найти клиента", "error");
      }
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  }

  function applyOfflineClientSave(payload, form, toastMessage) {
    // Локальное «сохранение» клиента: ставим state.currentClient без id,
    // кладём в офлайн-кэш и в order-form draft. При появлении сети
    // offline-sync сделает upsert по паспорту и заменит id=null на реальный.
    state.currentClient = {
      id: null,
      passport_no: payload.passport_no,
      full_name: payload.full_name,
      phone: payload.phone || "",
      address: payload.address || "",
      created_at: null,
    };
    renderClient();
    toggleRegistrationForm(false);
    if (form && typeof form.reset === "function") {
      form.reset();
    }
    nodes.passportInput.value = payload.passport_no;
    if (draftStore) {
      draftStore.clear(CLIENT_DRAFT_KEY);
    }
    bumpClientInCache(state.currentClient);
    scheduleOrderDraftSave();
    utils.showToast(
      toastMessage || "Клиент сохранён локально — будет создан/обновлён в БД при появлении сети",
      "info"
    );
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

    // Офлайн-ветка: сеть не дёргаем, сохраняем в локальный кэш.
    if (navigator.onLine === false) {
      applyOfflineClientSave(payload, form);
      return;
    }

    try {
      utils.setButtonLoading(submitButton, true, "Сохранение...");
      state.currentClient = await registerClient(payload);
      renderClient();
      toggleRegistrationForm(false);
      form.reset();
      nodes.passportInput.value = state.currentClient.passport_no;
      if (draftStore) {
        draftStore.clear(CLIENT_DRAFT_KEY);
      }
      bumpClientInCache(state.currentClient);
      scheduleOrderDraftSave();
      utils.showToast("Клиент зарегистрирован", "success");
    } catch (error) {
      if (isNetworkError(error)) {
        // Сеть отвалилась между кликом и ответом — деградируем в локальное сохранение.
        applyOfflineClientSave(
          payload,
          form,
          "Сеть отвалилась — клиент сохранён локально, отправим при появлении сети"
        );
      } else {
        utils.showToast(error.message || "Не удалось сохранить клиента", "error");
      }
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  }

  function collectOfflineClientData() {
    // Источник 1: уже найденный/зарегистрированный клиент в state.
    if (state.currentClient && state.currentClient.passport_no) {
      return {
        client_id: state.currentClient.id || null,
        passport_no: state.currentClient.passport_no,
        full_name: state.currentClient.full_name || "",
        phone: state.currentClient.phone || "",
        address: state.currentClient.address || "",
      };
    }

    // Источник 2: черновик формы регистрации клиента
    // (на случай, когда сеть отвалилась до завершения регистрации).
    if (draftStore) {
      var draft = draftStore.load(CLIENT_DRAFT_KEY);
      if (draft && draft.passport_no && draft.full_name) {
        return {
          client_id: null,
          passport_no: String(draft.passport_no).trim(),
          full_name: String(draft.full_name).trim(),
          phone: String(draft.phone || "").trim(),
          address: String(draft.address || "").trim(),
        };
      }
    }

    return null;
  }

  function buildEquipmentSnapshot(item) {
    if (!item) {
      return null;
    }
    return {
      name: item.name,
      inventory_no: item.inventory_no,
      price_per_day: item.price_per_day,
      price_per_hour: item.price_per_hour,
    };
  }

  function computeTotalPreview(item, unit, duration) {
    if (!item || !duration) {
      return 0;
    }
    var price = unit === "hour" ? Number(item.price_per_hour || 0) : Number(item.price_per_day || 0);
    return price * duration;
  }

  function emitPendingOrdersChanged() {
    try {
      window.dispatchEvent(new CustomEvent("rental:pending-orders-changed"));
    } catch (error) {
      // no-op для старых браузеров
    }
  }

  function handleOfflineOrderCreate(rentalDuration, rentalUnit) {
    if (!pendingOrders) {
      utils.showToast(
        "Локальное хранилище недоступно — оформление в офлайне невозможно",
        "error"
      );
      return false;
    }

    var clientData = collectOfflineClientData();
    if (!clientData || !clientData.passport_no || !clientData.full_name) {
      utils.showToast(
        "Введите данные клиента (паспорт и ФИО), оформление в офлайне без них невозможно",
        "error"
      );
      return false;
    }

    var snapshot = buildEquipmentSnapshot(state.selectedEquipment);
    var totalPreview = computeTotalPreview(state.selectedEquipment, rentalUnit, rentalDuration);
    var clientOrderId = pendingOrders.add({
      client_data: {
        passport_no: clientData.passport_no,
        full_name: clientData.full_name,
        phone: clientData.phone,
        address: clientData.address,
      },
      known_client_id: clientData.client_id || null,
      equipment_id: state.selectedEquipment.id,
      equipment_snapshot: snapshot,
      rental_unit: rentalUnit,
      rental_duration: rentalDuration,
      total_cost_preview: totalPreview,
    });

    state.createdOrder = {
      is_local: true,
      client_order_id: clientOrderId,
      is_saved_to_db: false,
    };

    renderOrderResult();
    if (nodes.resultBox && typeof nodes.resultBox.scrollIntoView === "function") {
      nodes.resultBox.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    utils.showToast(
      "Заказ оформлен локально, синхронизируется при появлении сети",
      "info"
    );

    // Черновик заказа больше не нужен — заказ перешёл в очередь pending.
    if (draftStore) {
      draftStore.clear(ORDER_DRAFT_KEY);
    }

    emitPendingOrdersChanged();
    return true;
  }

  async function handleOrderCreate(event) {
    event.preventDefault();

    var submitButton = event.currentTarget.querySelector('button[type="submit"]');
    var rentalDuration = Number(nodes.rentalDuration.value || 0);
    var rentalUnit = getSelectedRentalUnit();

    if (!state.selectedEquipment) {
      utils.showToast("Выберите оборудование", "error");
      return;
    }

    if (!Number.isInteger(rentalDuration) || rentalDuration <= 0) {
      utils.showToast("Срок аренды должен быть положительным целым числом", "error");
      return;
    }

    // === Офлайн-ветка: сразу складываем заказ в pending. ===
    if (navigator.onLine === false) {
      handleOfflineOrderCreate(rentalDuration, rentalUnit);
      return;
    }

    // === Онлайн-ветка: обычный путь к серверу. ===
    if (!state.currentClient) {
      utils.showToast("Сначала выберите клиента", "error");
      return;
    }

    utils.setButtonLoading(submitButton, true, "Оформление...");

    // Клиент был «сохранён локально» в офлайне (id=null), но сейчас сеть есть —
    // сначала upsert клиента, чтобы получить реальный id, затем создаём заказ.
    if (!state.currentClient.id) {
      try {
        var upserted = await registerClient({
          passport_no: state.currentClient.passport_no,
          full_name: state.currentClient.full_name,
          phone: state.currentClient.phone || "",
          address: state.currentClient.address || "",
        });
        state.currentClient = upserted;
        renderClient();
        bumpClientInCache(upserted);
        scheduleOrderDraftSave();
      } catch (error) {
        utils.setButtonLoading(submitButton, false);
        // Сеть отвалилась прямо сейчас — пишем заказ локально, клиент уйдёт upsert'ом
        // в offline-sync вместе с заказом.
        if (isNetworkError(error) || navigator.onLine === false) {
          handleOfflineOrderCreate(rentalDuration, rentalUnit);
        } else {
          utils.showToast(error.message || "Не удалось зарегистрировать клиента", "error");
        }
        return;
      }
    }

    try {
      state.createdOrder = await createOrder({
        client_id: state.currentClient.id,
        equipment_id: state.selectedEquipment.id,
        rental_unit: rentalUnit,
        rental_duration: rentalDuration,
      });
    } catch (error) {
      utils.setButtonLoading(submitButton, false);

      // Сетевой сбой во время онлайн-отправки — деградируем в офлайн-сценарий,
      // чтобы кассир не потерял ввод и заказ ушёл в очередь pending.
      if (isNetworkError(error) || navigator.onLine === false) {
        handleOfflineOrderCreate(rentalDuration, rentalUnit);
      } else {
        utils.showToast(error.message || "Не удалось оформить заказ", "error");
      }
      return;
    }

    renderOrderResult();
    utils.showToast("Заказ оформлен", "success");
    nodes.resultBox.scrollIntoView({ behavior: "smooth", block: "center" });

    // Заказ зафиксирован сервером — черновик формы больше не нужен.
    if (draftStore) {
      draftStore.clear(ORDER_DRAFT_KEY);
    }

    try {
      await loadEquipment();
      nodes.equipmentSelect.value = "";
      updateSelectedEquipment();
      renderPreview();
    } catch (error) {
      utils.showToast(
        error.message || "Список оборудования не обновился — перезагрузите страницу",
        "info"
      );
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  }

  // === Init ===
  function bindEvents() {
    nodes.passportForm.addEventListener("submit", handlePassportSearch);
    nodes.clientRegisterForm.addEventListener("submit", handleClientRegister);
    nodes.submitForm.addEventListener("submit", handleOrderCreate);

    nodes.equipmentSelect.addEventListener("change", function () {
      updateSelectedEquipment();
      renderPreview();
      scheduleOrderDraftSave();
    });

    nodes.rentalDuration.addEventListener("input", function () {
      renderPreview();
      scheduleOrderDraftSave();
    });

    nodes.rentalUnitInputs.forEach(function (input) {
      input.addEventListener("change", function () {
        renderPreview();
        scheduleOrderDraftSave();
      });
    });

    nodes.passportInput.addEventListener("input", scheduleOrderDraftSave);

    // Черновик формы регистрации клиента.
    var clientFields = [
      nodes.registerPassport,
      nodes.registerFullName,
      nodes.registerPhone,
      nodes.registerAddress,
    ];
    clientFields.forEach(function (field) {
      if (!field) {
        return;
      }
      field.addEventListener("input", scheduleClientDraftSave);
    });

    nodes.openContractButton.addEventListener("click", function () {
      if (state.createdOrder && state.createdOrder.order_number) {
        utils.openContract(state.createdOrder.order_number);
      }
    });

    // Видимость кнопки «Открыть договор» зависит от navigator.onLine —
    // пересчитываем при каждом переходе сети, если у нас есть отрисованный заказ.
    function rerenderOnNetworkChange() {
      if (state.createdOrder) {
        renderOrderResult();
      }
    }
    window.addEventListener("online", rerenderOnNetworkChange);
    window.addEventListener("offline", rerenderOnNetworkChange);
  }

  // === Public API для offline-sync ===
  function applySyncedOrder(clientOrderId, serverOrder) {
    // Если открыт результат с тем же client_order_id — заменяем локальную
    // карточку на реальный заказ с номером и снова включаем кнопку договора.
    if (
      !state.createdOrder ||
      !state.createdOrder.is_local ||
      state.createdOrder.client_order_id !== clientOrderId
    ) {
      return false;
    }
    state.createdOrder = Object.assign({}, serverOrder, {
      is_local: false,
      is_saved_to_db: true,
      client_order_id: clientOrderId,
    });
    renderOrderResult();
    return true;
  }

  function refreshEquipmentSilently() {
    // Используется offline-sync после успешной синхронизации, чтобы
    // освежить список доступного оборудования.
    return loadEquipment().catch(function () { /* no-op */ });
  }

  window.OrderForm = {
    applySyncedOrder: applySyncedOrder,
    refreshEquipmentSilently: refreshEquipmentSilently,
    bumpClientInCache: bumpClientInCache,
  };

  async function init() {
    cacheNodes();
    bindEvents();
    renderClient();
    renderOrderResult();

    // Сначала пробуем восстановить черновик регистрации — это быстрая операция,
    // не требующая сети, и если форма должна быть открыта, лучше показать её сразу.
    restoreClientDraft();

    var orderDraftResult = restoreOrderDraft();
    var notifiedAboutRestore = false;

    if (orderDraftResult && orderDraftResult.restored) {
      utils.showToast("Восстановлен черновик формы", "info");
      notifiedAboutRestore = true;
    }

    // Параллельно с загрузкой оборудования подтягиваем 10 последних клиентов
    // в локальный кэш — нужны только для офлайн-поиска по паспорту.
    loadRecentClients();

    try {
      await loadEquipment();
      if (orderDraftResult && orderDraftResult.selectedEquipmentId) {
        var equipmentRestored = applyEquipmentFromDraft(orderDraftResult.selectedEquipmentId);
        if (equipmentRestored && !notifiedAboutRestore) {
          utils.showToast("Восстановлен черновик формы", "info");
        }
        renderPreview();
      } else if (orderDraftResult && orderDraftResult.restored) {
        renderPreview();
      }
    } catch (error) {
      nodes.equipmentInfo.innerHTML =
        '<div class="error-state">' + utils.escapeHtml(error.message || "Не удалось загрузить оборудование") + "</div>";
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
