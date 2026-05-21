(function () {
  // Очередь pending-заказов в localStorage.
  //
  // Принципы:
  //   1. Авторитативное хранилище НЕ это — заказ авторитативен только после
  //      успешного POST /api/v1/orders. До этого pending является UX-буфером
  //      на случай отсутствия сети.
  //   2. Все операции тихо деградируют, если localStorage недоступен:
  //      add() возвращает null, list() возвращает [], remove/update — no-op.
  //   3. Структура жёстко контролируется фронтом, бэкенд про эти записи
  //      ничего не знает.

  var STORAGE_KEY = "rental:pending-orders";

  function getStorage() {
    try {
      var storage = window.localStorage;
      var probeKey = "__rental_pending_probe__";
      storage.setItem(probeKey, "1");
      storage.removeItem(probeKey);
      return storage;
    } catch (error) {
      return null;
    }
  }

  function readAll() {
    var storage = getStorage();
    if (!storage) {
      return [];
    }

    var raw;
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch (error) {
      return [];
    }

    if (!raw) {
      return [];
    }

    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      try {
        storage.removeItem(STORAGE_KEY);
      } catch (e) { /* no-op */ }
      return [];
    }

    if (!Array.isArray(parsed)) {
      try {
        storage.removeItem(STORAGE_KEY);
      } catch (e) { /* no-op */ }
      return [];
    }

    return parsed;
  }

  function writeAll(items) {
    var storage = getStorage();
    if (!storage) {
      return false;
    }
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(items));
      return true;
    } catch (error) {
      // QuotaExceeded и т. п. — молчим.
      return false;
    }
  }

  function generateClientOrderId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    // Безопасный fallback для старых браузеров (вряд ли понадобится в Chromium >= 92).
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function add(order) {
    var items = readAll();
    var record = Object.assign(
      {
        client_order_id: generateClientOrderId(),
        client_data: null,
        equipment_id: null,
        equipment_snapshot: null,
        rental_unit: "day",
        rental_duration: 0,
        total_cost_preview: 0,
        created_at_local: new Date().toISOString(),
        is_saved_to_db: false,
        last_sync_error: null,
        sync_status: "pending",
      },
      order || {}
    );

    if (!record.client_order_id) {
      record.client_order_id = generateClientOrderId();
    }

    items.push(record);
    writeAll(items);
    return record.client_order_id;
  }

  function list() {
    return readAll();
  }

  function remove(clientOrderId) {
    if (!clientOrderId) {
      return;
    }
    var items = readAll();
    var next = items.filter(function (item) {
      return item && item.client_order_id !== clientOrderId;
    });
    if (next.length !== items.length) {
      writeAll(next);
    }
  }

  function update(clientOrderId, patch) {
    if (!clientOrderId || !patch || typeof patch !== "object") {
      return null;
    }
    var items = readAll();
    var changed = false;
    var updated = null;
    var next = items.map(function (item) {
      if (item && item.client_order_id === clientOrderId) {
        changed = true;
        updated = Object.assign({}, item, patch);
        return updated;
      }
      return item;
    });
    if (changed) {
      writeAll(next);
    }
    return updated;
  }

  function find(clientOrderId) {
    if (!clientOrderId) {
      return null;
    }
    var items = readAll();
    for (var i = 0; i < items.length; i += 1) {
      if (items[i] && items[i].client_order_id === clientOrderId) {
        return items[i];
      }
    }
    return null;
  }

  function count() {
    return readAll().length;
  }

  window.PendingOrders = {
    STORAGE_KEY: STORAGE_KEY,
    add: add,
    list: list,
    remove: remove,
    update: update,
    find: find,
    count: count,
    generateClientOrderId: generateClientOrderId,
  };
})();
