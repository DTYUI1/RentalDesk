(function () {
  // Тонкая обёртка над localStorage для черновиков форм.
  //
  // Принципы:
  //   1. Хранятся только JSON-сериализуемые объекты + ISO-метка времени.
  //   2. TTL = 24 часа: записи старше игнорируются и автоматически удаляются при чтении.
  //   3. Все методы безопасно деградируют, если localStorage недоступен
  //      (приватный режим Safari, отключённое хранилище, парсинг сломан и т.д.).
  //   4. Авторитативные данные сюда не пишем — это исключительно UX-механизм
  //      "не потерять введённое".

  var TTL_MS = 24 * 60 * 60 * 1000; // 24 часа

  function getStorage() {
    try {
      var storage = window.localStorage;
      // Пробный вызов — Safari в private mode пускает getter, но кидает на setItem.
      var probeKey = "__rental_draft_probe__";
      storage.setItem(probeKey, "1");
      storage.removeItem(probeKey);
      return storage;
    } catch (error) {
      return null;
    }
  }

  function save(key, value) {
    var storage = getStorage();
    if (!storage || !key) {
      return;
    }

    try {
      var envelope = {
        data: value,
        savedAt: new Date().toISOString(),
      };
      storage.setItem(key, JSON.stringify(envelope));
    } catch (error) {
      // QuotaExceeded / circular JSON / прочие сюрпризы — просто молчим.
    }
  }

  function load(key) {
    var storage = getStorage();
    if (!storage || !key) {
      return null;
    }

    var raw;
    try {
      raw = storage.getItem(key);
    } catch (error) {
      return null;
    }

    if (!raw) {
      return null;
    }

    var envelope;
    try {
      envelope = JSON.parse(raw);
    } catch (error) {
      // Сломанная запись — выбрасываем, чтобы не отравлять последующие чтения.
      try {
        storage.removeItem(key);
      } catch (e) { /* no-op */ }
      return null;
    }

    if (!envelope || typeof envelope !== "object" || !envelope.savedAt) {
      try {
        storage.removeItem(key);
      } catch (e) { /* no-op */ }
      return null;
    }

    var savedAt = Date.parse(envelope.savedAt);
    if (Number.isNaN(savedAt)) {
      try {
        storage.removeItem(key);
      } catch (e) { /* no-op */ }
      return null;
    }

    if (Date.now() - savedAt > TTL_MS) {
      try {
        storage.removeItem(key);
      } catch (e) { /* no-op */ }
      return null;
    }

    return envelope.data == null ? null : envelope.data;
  }

  function clear(key) {
    var storage = getStorage();
    if (!storage || !key) {
      return;
    }

    try {
      storage.removeItem(key);
    } catch (error) {
      // no-op
    }
  }

  window.DraftStore = {
    save: save,
    load: load,
    clear: clear,
    TTL_MS: TTL_MS,
    KEYS: {
      ORDER_FORM: "rental:draft:order-form",
      CLIENT_REGISTER: "rental:draft:client-register",
    },
  };
})();
