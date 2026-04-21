(function () {
  var apiRequest = window.AppUtils.apiRequest;
  var setButtonLoading = window.AppUtils.setButtonLoading;

  async function loadEmployeeInfo() {
    var employee = await apiRequest("/api/v1/auth/me");
    var nameNode = document.getElementById("employee-name");
    var codeNode = document.getElementById("employee-code");

    if (nameNode) {
      nameNode.textContent = employee.full_name || employee.username;
    }
    if (codeNode) {
      codeNode.textContent = "Сотрудник " + employee.employee_code;
    }

    return employee;
  }

  async function logout() {
    var button = document.getElementById("logout-button");
    try {
      setButtonLoading(button, true, "Выход...");
      await apiRequest("/api/v1/auth/logout", { method: "POST" });
      window.location.href = "/login";
    } catch (error) {
      window.AppUtils.showToast(error.message || "Не удалось выйти", "error");
      setButtonLoading(button, false);
    }
  }

  async function initHeader() {
    if (typeof window.renderHeader !== "function") {
      return;
    }

    window.renderHeader();

    var logoutButton = document.getElementById("logout-button");
    if (logoutButton) {
      logoutButton.addEventListener("click", logout);
    }

    try {
      await loadEmployeeInfo();
    } catch (error) {
      if (error.status !== 401) {
        window.AppUtils.showToast(error.message || "Не удалось загрузить профиль", "error");
      }
    }
  }

  document.addEventListener("DOMContentLoaded", initHeader);

  window.AppHeader = {
    loadEmployeeInfo: loadEmployeeInfo,
    logout: logout,
  };
})();
