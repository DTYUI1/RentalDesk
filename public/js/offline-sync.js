(function () {
  // Фоновая синхронизация отложенных (pending) заказов.
  //
  // Алгоритм:
  //   1. На загрузке страницы вешаем listener на 'online' и пробуем запустить
  //      синхронизацию, если уже онлайн и есть pending.
  //   2. Для каждого pending в порядке создания:
  //        a) POST /api/v1/clients (бэкенд работает в режиме upsert по паспорту);
  //        b) POST /api/v1/orders с client_order_id для идемпотентности.
  //   3. Сетевые сбои (TypeError, status===0) и 5xx — прерывают цикл; ждём
  //      следующего перехода в online.
  //   4. 4xx считаем валидационной ошибкой — pending остаётся в очереди со
  //      статусом 'failed' и last_sync_error, чтобы менеджер увидел проблему.

  var utils = window.AppUtils;
  var pendingOrders = window.PendingOrders;

  var isSyncing = false;

  function isNetworkError(error) {
    if (!error) {
      return false;
    }
    if (error instanceof TypeError) {
      return true;
    }
    if (error.status === 0) {
      return true;
    }
    return false;
  }

  function shortId(clientOrderId) {
    return String(clientOrderId || "").slice(0, 8);
  }

  function emitChanged() {
    try {
      window.dispatchEvent(new CustomEvent("rental:pending-orders-changed"));
    } catch (error) {
      // no-op
    }
  }

  async function upsertClient(clientData) {
    return utils.apiRequest("/api/v1/clients", {
      method: "POST",
      body: {
        passport_no: clientData.passport_no,
        full_name: clientData.full_name,
        phone: clientData.phone || "",
        address: clientData.address || "",
      },
    });
  }

  async function postOrder(payload) {
    return utils.apiRequest("/api/v1/orders", {
      method: "POST",
      body: payload,
    });
  }

  function markFailed(clientOrderId, message) {
    pendingOrders.update(clientOrderId, {
      sync_status: "failed",
      last_sync_error: message || "Не удалось синхронизировать заказ",
    });
    emitChanged();
  }

  async function syncOne(pending) {
    var clientOrderId = pending.client_order_id;

    pendingOrders.update(clientOrderId, {
      sync_status: "syncing",
      last_sync_error: null,
    });
    emitChanged();

    // === 1. Клиент. Бэкенд upsert по паспорту, ответ — ClientResponse. ===
    var client;
    try {
      client = await upsertClient(pending.client_data || {});
    } catch (error) {
      if (isNetworkError(error) || (error.status >= 500 && error.status < 600)) {
        // Возвращаем статус обратно в pending и прерываем цикл —
        // ждём следующего online.
        pendingOrders.update(clientOrderId, { sync_status: "pending" });
        emitChanged();
        return { kind: "abort" };
      }
      // 4xx: валидация, конфликты данных. Помечаем failed, идём дальше.
      markFailed(clientOrderId, error.message || "Не удалось upsert клиента");
      return { kind: "failed" };
    }

    if (!client || !client.id) {
      markFailed(clientOrderId, "Сервер вернул некорректный ответ по клиенту");
      return { kind: "failed" };
    }

    // Поднимаем клиента в офлайн-кэше, чтобы он сразу стал доступен
    // для поиска по паспорту в следующем офлайн-сценарии.
    if (window.OrderForm && typeof window.OrderForm.bumpClientInCache === "function") {
      window.OrderForm.bumpClientInCache(client);
    }

    // === 2. Заказ. client_order_id даёт идемпотентность на бэкенде. ===
    var order;
    try {
      order = await postOrder({
        client_id: client.id,
        equipment_id: pending.equipment_id,
        rental_unit: pending.rental_unit,
        rental_duration: pending.rental_duration,
        client_order_id: clientOrderId,
      });
    } catch (error) {
      if (isNetworkError(error) || (error.status >= 500 && error.status < 600)) {
        pendingOrders.update(clientOrderId, { sync_status: "pending" });
        emitChanged();
        return { kind: "abort" };
      }

      if (error.status === 409) {
        markFailed(
          clientOrderId,
          "Оборудование уже сдано в другом заказе"
        );
        if (utils && typeof utils.showToast === "function") {
          utils.showToast(
            "Заказ #" + shortId(clientOrderId) + " не удалось синхронизировать: оборудование уже сдано",
            "error"
          );
        }
        return { kind: "failed" };
      }

      markFailed(clientOrderId, error.message || "Не удалось создать заказ");
      return { kind: "failed" };
    }

    // === 3. Успех. Удаляем pending, обновляем UI, если страница открыта. ===
    pendingOrders.remove(clientOrderId);

    if (window.OrderForm && typeof window.OrderForm.applySyncedOrder === "function") {
      window.OrderForm.applySyncedOrder(clientOrderId, order);
    }

    if (utils && typeof utils.showToast === "function") {
      var displayNumber = order && order.order_number ? order.order_number : shortId(clientOrderId);
      utils.showToast("Заказ #" + displayNumber + " синхронизирован", "success");
    }

    emitChanged();
    return { kind: "ok", order: order };
  }

  async function syncAll() {
    if (isSyncing) {
      return;
    }
    if (!pendingOrders) {
      return;
    }
    if (navigator.onLine === false) {
      return;
    }

    var queue = pendingOrders.list();
    if (!queue || !queue.length) {
      return;
    }

    isSyncing = true;
    try {
      for (var i = 0; i < queue.length; i += 1) {
        var pending = queue[i];
        if (!pending || !pending.client_order_id) {
          continue;
        }
        // Если запись уже синкается параллельно — пропускаем
        // (не должно случиться, защитная мера).
        if (pending.sync_status === "syncing") {
          continue;
        }

        var result;
        try {
          result = await syncOne(pending);
        } catch (error) {
          // Любая необработанная ошибка трактуется как остановка цикла.
          break;
        }

        if (!result || result.kind === "abort") {
          break;
        }
        // 'ok' и 'failed' — продолжаем со следующим.
      }

      // После прохода обновляем оборудование (на странице оформления),
      // чтобы только что синхронизированный заказ убрал технику из списка.
      if (window.OrderForm && typeof window.OrderForm.refreshEquipmentSilently === "function") {
        window.OrderForm.refreshEquipmentSilently();
      }
    } finally {
      isSyncing = false;
      emitChanged();
    }
  }

  function setup() {
    if (!pendingOrders) {
      return;
    }

    window.addEventListener("online", function () {
      syncAll();
    });

    // Если страница загрузилась уже онлайн и есть pending — стартуем сразу.
    if (navigator.onLine !== false && pendingOrders.count() > 0) {
      // Небольшая задержка, чтобы успел инициализироваться order-form.js
      // и его applySyncedOrder был доступен.
      setTimeout(syncAll, 250);
    }
  }

  document.addEventListener("DOMContentLoaded", setup);

  window.OfflineSync = {
    syncAll: syncAll,
  };
})();
