(function () {
  var apiRequest = window.AppUtils.apiRequest;
  var setButtonLoading = window.AppUtils.setButtonLoading;
  var showToast = window.AppUtils.showToast;

  // === API ===
  async function checkExistingSession() {
    try {
      await apiRequest("/api/v1/auth/me", { redirectOn401: false });
      window.location.href = "/";
    } catch (error) {
      if (error.status !== 401) {
        showToast(error.message || "Не удалось проверить сессию", "error");
      }
    }
  }

  // === Handlers ===
  async function handleSubmit(event) {
    event.preventDefault();

    var form = event.currentTarget;
    var submitButton = form.querySelector('button[type="submit"]');
    var formData = new FormData(form);
    var username = String(formData.get("username") || "").trim();
    var password = String(formData.get("password") || "").trim();

    if (!username || !password) {
      showToast("Введите логин и пароль", "error");
      return;
    }

    try {
      setButtonLoading(submitButton, true, "Вход...");
      await apiRequest("/api/v1/auth/login", {
        method: "POST",
        body: {
          username: username,
          password: password,
        },
        redirectOn401: false,
      });
      showToast("Сессия открыта", "success");
      window.location.href = "/";
    } catch (error) {
      showToast(error.message || "Не удалось войти", "error");
      setButtonLoading(submitButton, false);
    }
  }

  // === Init ===
  function init() {
    checkExistingSession();
    var form = document.getElementById("login-form");
    if (form) {
      form.addEventListener("submit", handleSubmit);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
