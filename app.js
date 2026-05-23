const state = {
  user: null,
  users: [],
  tasks: [],
  reports: [],
  summary: {
    totalTasks: 0,
    completedTasks: 0,
    inProgressTasks: 0,
    employeeCount: 0,
    completionRate: 0
  },
  filters: {
    assigneeId: "Todos",
    status: "Todos"
  }
};

const elements = {
  loginView: document.getElementById("loginView"),
  appView: document.getElementById("appView"),
  loginForm: document.getElementById("loginForm"),
  loginEmail: document.getElementById("loginEmail"),
  loginPassword: document.getElementById("loginPassword"),
  loginError: document.getElementById("loginError"),
  logoutBtn: document.getElementById("logoutBtn"),
  appFeedback: document.getElementById("appFeedback"),
  currentUserName: document.getElementById("currentUserName"),
  currentUserMeta: document.getElementById("currentUserMeta"),
  heroMessage: document.getElementById("heroMessage"),
  statTotalTasks: document.getElementById("statTotalTasks"),
  statInProgress: document.getElementById("statInProgress"),
  statCompleted: document.getElementById("statCompleted"),
  statCompletionRate: document.getElementById("statCompletionRate"),
  focusTitle: document.getElementById("focusTitle"),
  focusBody: document.getElementById("focusBody"),
  focusUsers: document.getElementById("focusUsers"),
  focusReports: document.getElementById("focusReports"),
  focusTasks: document.getElementById("focusTasks"),
  userForm: document.getElementById("userForm"),
  userRoleLabel: document.getElementById("userRoleLabel"),
  userName: document.getElementById("userName"),
  userTitle: document.getElementById("userTitle"),
  userEmail: document.getElementById("userEmail"),
  userPhone: document.getElementById("userPhone"),
  userPassword: document.getElementById("userPassword"),
  userRole: document.getElementById("userRole"),
  userList: document.getElementById("userList"),
  taskForm: document.getElementById("taskForm"),
  taskTitle: document.getElementById("taskTitle"),
  taskDescription: document.getElementById("taskDescription"),
  taskAssignee: document.getElementById("taskAssignee"),
  taskPriority: document.getElementById("taskPriority"),
  taskDueDate: document.getElementById("taskDueDate"),
  taskStatus: document.getElementById("taskStatus"),
  taskFilterAssignee: document.getElementById("taskFilterAssignee"),
  taskFilterStatus: document.getElementById("taskFilterStatus"),
  taskList: document.getElementById("taskList"),
  reportForm: document.getElementById("reportForm"),
  reportUser: document.getElementById("reportUser"),
  reportPeriod: document.getElementById("reportPeriod"),
  reportNotes: document.getElementById("reportNotes"),
  reportPreview: document.getElementById("reportPreview"),
  generateReportBtn: document.getElementById("generateReportBtn"),
  reportList: document.getElementById("reportList")
};

elements.loginForm.addEventListener("submit", handleLogin);
elements.logoutBtn.addEventListener("click", handleLogout);
elements.userForm.addEventListener("submit", handleCreateUser);
elements.taskForm.addEventListener("submit", handleCreateTask);
elements.taskFilterAssignee.addEventListener("change", () => {
  state.filters.assigneeId = elements.taskFilterAssignee.value;
  renderTasks();
});
elements.taskFilterStatus.addEventListener("change", () => {
  state.filters.status = elements.taskFilterStatus.value;
  renderTasks();
});
elements.generateReportBtn.addEventListener("click", handleGenerateReport);
elements.reportForm.addEventListener("submit", handleCreateReport);

initialize();

async function initialize() {
  try {
    const session = await api("/api/session");
    state.user = session.user;
    await loadBootstrap();
  } catch (error) {
    showLogin();
  }
}

async function handleLogin(event) {
  event.preventDefault();
  hideFeedback(elements.loginError);

  try {
    const payload = await api("/api/login", {
      method: "POST",
      body: {
        email: elements.loginEmail.value.trim(),
        password: elements.loginPassword.value
      }
    });

    state.user = payload.user;
    elements.loginForm.reset();
    await loadBootstrap();
  } catch (error) {
    showFeedback(elements.loginError, error.message);
  }
}

async function handleLogout() {
  try {
    await api("/api/logout", { method: "POST" });
  } catch (error) {
    console.warn(error);
  }

  state.user = null;
  state.users = [];
  state.tasks = [];
  state.reports = [];
  showLogin();
}

async function loadBootstrap() {
  const payload = await api("/api/bootstrap");
  state.user = payload.user;
  state.users = payload.users;
  state.tasks = payload.tasks;
  state.reports = payload.reports;
  state.summary = payload.summary;
  renderApp();
}

function renderApp() {
  const manager = isManager();

  elements.loginView.classList.add("hidden");
  elements.appView.classList.remove("hidden");
  hideFeedback(elements.loginError);
  hideFeedback(elements.appFeedback);

  elements.currentUserName.textContent = state.user.name;
  elements.currentUserMeta.textContent = `${capitalize(state.user.role)} · ${state.user.title || "Sin cargo"}`;
  elements.heroMessage.textContent = manager
    ? "Asignas trabajo, das seguimiento y compartes reportes desde un solo lugar."
    : "Aqui puedes revisar tus tareas y ver los reportes que tu lider te comparte.";

  elements.userForm.classList.toggle("hidden", !manager);
  elements.taskForm.classList.toggle("hidden", !manager);
  elements.reportForm.classList.toggle("hidden", !manager);
  elements.userRoleLabel.classList.toggle("hidden", state.user.role !== "admin");

  renderStats();
  renderUsers();
  renderSelectors();
  renderTasks();
  renderReports();
  renderFocusPanel();
}

function showLogin() {
  elements.loginView.classList.remove("hidden");
  elements.appView.classList.add("hidden");
}

function renderStats() {
  elements.statTotalTasks.textContent = String(state.summary.totalTasks || 0);
  elements.statInProgress.textContent = String(state.summary.inProgressTasks || 0);
  elements.statCompleted.textContent = String(state.summary.completedTasks || 0);
  elements.statCompletionRate.textContent = `${state.summary.completionRate || 0}%`;
}

function renderFocusPanel() {
  elements.focusUsers.textContent = String(state.users.length);
  elements.focusReports.textContent = String(state.reports.length);
  elements.focusTasks.textContent = String(state.tasks.length);

  if (isManager()) {
    elements.focusTitle.textContent = "Pulso del equipo";
    elements.focusBody.textContent = `Hoy ves ${state.summary.totalTasks} tareas y ${state.reports.length} reportes guardados. Usa este panel para mantener ritmo y contexto.`;
    return;
  }

  const pending = state.tasks.filter((task) => task.status === "Pendiente").length;
  elements.focusTitle.textContent = "Tu semana";
  elements.focusBody.textContent = pending
    ? `Tienes ${pending} tarea(s) pendiente(s). Mantener actualizado tu estado ayuda a que el equipo planifique mejor.`
    : "No tienes tareas pendientes. Revisa tus reportes y mantente alineado con el siguiente foco.";
}

function renderSelectors() {
  const employeeOptions = getEmployees().map((user) => ({
    value: user.id,
    label: user.name
  }));

  fillSelect(elements.taskAssignee, employeeOptions, "Selecciona un empleado");
  fillSelect(elements.reportUser, employeeOptions, "Selecciona un empleado");

  const filterOptions = isManager()
    ? [{ value: "Todos", label: "Todos los empleados" }, ...employeeOptions]
    : [{ value: "Todos", label: "Mis tareas" }];

  fillSelect(elements.taskFilterAssignee, filterOptions, null, state.filters.assigneeId);
  if (!filterOptions.some((item) => item.value === state.filters.assigneeId)) {
    state.filters.assigneeId = "Todos";
    elements.taskFilterAssignee.value = "Todos";
  }
}

function renderUsers() {
  elements.userList.innerHTML = "";

  const visibleUsers = state.users.filter((user) => {
    if (isManager()) {
      return true;
    }

    return user.id === state.user.id;
  });

  visibleUsers.forEach((user) => {
    const card = document.createElement("article");
    card.className = "user-card";
    card.innerHTML = `
      <div>
        <strong>${escapeHtml(user.name)}</strong>
        <p>${escapeHtml(user.title || "Sin cargo")}</p>
        <small>${escapeHtml(user.email)}${user.phone ? ` · ${escapeHtml(user.phone)}` : ""}</small>
      </div>
      <span class="role-pill">${escapeHtml(user.role)}</span>
    `;
    elements.userList.appendChild(card);
  });
}

function renderTasks() {
  elements.taskList.innerHTML = "";

  const filteredTasks = state.tasks.filter((task) => {
    const assigneeMatches = state.filters.assigneeId === "Todos" || task.assigneeId === state.filters.assigneeId;
    const statusMatches = state.filters.status === "Todos" || task.status === state.filters.status;
    return assigneeMatches && statusMatches;
  });

  filteredTasks.forEach((task) => {
    const assignee = state.users.find((user) => user.id === task.assigneeId);
    const card = document.createElement("article");
    card.className = "task-card";

    const canDelete = isManager();
    const statusDisabled = !isManager() && task.assigneeId !== state.user.id;

    card.innerHTML = `
      <div class="task-topline">
        <span class="badge ${task.priority.toLowerCase()}">${escapeHtml(task.priority)}</span>
        <select data-task-status ${statusDisabled ? "disabled" : ""}>
          <option value="Pendiente">Pendiente</option>
          <option value="En progreso">En progreso</option>
          <option value="Completada">Completada</option>
        </select>
      </div>
      <div>
        <strong>${escapeHtml(task.title)}</strong>
        <p>${escapeHtml(task.description || "Sin descripcion")}</p>
      </div>
      <div class="task-meta">
        <span>${escapeHtml(assignee?.name || "Sin responsable")}</span>
        <span>${task.dueDate ? `Limite: ${formatDate(task.dueDate)}` : "Sin fecha"}</span>
      </div>
      ${canDelete ? '<button type="button" class="ghost-btn" data-delete-task>Eliminar</button>' : ""}
    `;

    const statusPicker = card.querySelector("[data-task-status]");
    statusPicker.value = task.status;
    statusPicker.addEventListener("change", async (event) => {
      try {
        await api(`/api/tasks/${task.id}`, {
          method: "PATCH",
          body: { status: event.target.value }
        });
        await loadBootstrap();
      } catch (error) {
        showFeedback(elements.appFeedback, error.message);
      }
    });

    if (canDelete) {
      card.querySelector("[data-delete-task]").addEventListener("click", async () => {
        try {
          await api(`/api/tasks/${task.id}`, { method: "DELETE" });
          await loadBootstrap();
        } catch (error) {
          showFeedback(elements.appFeedback, error.message);
        }
      });
    }

    elements.taskList.appendChild(card);
  });
}

function renderReports() {
  elements.reportList.innerHTML = "";

  state.reports.forEach((report) => {
    const employee = state.users.find((user) => user.id === report.userId) || {};
    const reportText = report.preview;
    const emailSubject = encodeURIComponent(`Reporte de seguimiento - ${report.period}`);
    const emailBody = encodeURIComponent(reportText);
    const whatsappBody = encodeURIComponent(reportText);
    const whatsappLink = employee.phone
      ? `https://wa.me/57${employee.phone}?text=${whatsappBody}`
      : `https://wa.me/?text=${whatsappBody}`;

    const card = document.createElement("article");
    card.className = "report-card";
    card.innerHTML = `
      <div>
        <strong>${escapeHtml(employee.name || "Empleado")}</strong>
        <p>${escapeHtml(report.period)}</p>
        <small>Guardado el ${formatDateTime(report.createdAt)}</small>
      </div>
      <div class="report-actions">
        <button type="button" class="ghost-btn" data-copy-report>Copiar</button>
        <a class="button-link" href="mailto:${escapeAttribute(employee.email || "")}?subject=${emailSubject}&body=${emailBody}">Correo</a>
        <a class="button-link" href="${whatsappLink}" target="_blank" rel="noreferrer">WhatsApp</a>
      </div>
    `;

    card.querySelector("[data-copy-report]").addEventListener("click", async () => {
      const copied = await copyText(reportText);
      showFeedback(elements.appFeedback, copied ? "Reporte copiado al portapapeles." : "No se pudo copiar el reporte.", copied);
    });

    elements.reportList.appendChild(card);
  });
}

async function handleCreateUser(event) {
  event.preventDefault();

  try {
    await api("/api/users", {
      method: "POST",
      body: {
        name: elements.userName.value.trim(),
        title: elements.userTitle.value.trim(),
        email: elements.userEmail.value.trim(),
        phone: elements.userPhone.value.trim(),
        password: elements.userPassword.value.trim() || "Cambio123",
        role: elements.userRole.value
      }
    });

    elements.userForm.reset();
    await loadBootstrap();
    showFeedback(elements.appFeedback, "Usuario creado correctamente.", true);
  } catch (error) {
    showFeedback(elements.appFeedback, error.message);
  }
}

async function handleCreateTask(event) {
  event.preventDefault();

  try {
    await api("/api/tasks", {
      method: "POST",
      body: {
        title: elements.taskTitle.value.trim(),
        description: elements.taskDescription.value.trim(),
        assigneeId: elements.taskAssignee.value,
        priority: elements.taskPriority.value,
        dueDate: elements.taskDueDate.value,
        status: elements.taskStatus.value
      }
    });

    elements.taskForm.reset();
    elements.taskPriority.value = "Media";
    elements.taskStatus.value = "Pendiente";
    await loadBootstrap();
    showFeedback(elements.appFeedback, "Tarea guardada correctamente.", true);
  } catch (error) {
    showFeedback(elements.appFeedback, error.message);
  }
}

function handleGenerateReport() {
  try {
    elements.reportPreview.value = buildReportPreview(
      elements.reportUser.value,
      elements.reportPeriod.value.trim(),
      elements.reportNotes.value.trim()
    );
  } catch (error) {
    showFeedback(elements.appFeedback, error.message);
  }
}

async function handleCreateReport(event) {
  event.preventDefault();

  try {
    if (!elements.reportPreview.value.trim()) {
      handleGenerateReport();
    }

    await api("/api/reports", {
      method: "POST",
      body: {
        userId: elements.reportUser.value,
        period: elements.reportPeriod.value.trim(),
        notes: elements.reportNotes.value.trim(),
        preview: elements.reportPreview.value.trim()
      }
    });

    elements.reportForm.reset();
    await loadBootstrap();
    showFeedback(elements.appFeedback, "Reporte guardado correctamente.", true);
  } catch (error) {
    showFeedback(elements.appFeedback, error.message);
  }
}

function buildReportPreview(userId, period, notes) {
  const employee = state.users.find((user) => user.id === userId);
  if (!employee) {
    throw new Error("Selecciona un empleado para el reporte.");
  }

  const employeeTasks = state.tasks.filter((task) => task.assigneeId === userId);
  const completed = employeeTasks.filter((task) => task.status === "Completada");
  const inProgress = employeeTasks.filter((task) => task.status === "En progreso");
  const pending = employeeTasks.filter((task) => task.status === "Pendiente");

  const lines = [
    `Hola ${employee.name},`,
    "",
    `Reporte de seguimiento: ${period || "Periodo actual"}.`,
    "",
    "Resumen de tareas:",
    `- Completadas: ${completed.length}`,
    `- En progreso: ${inProgress.length}`,
    `- Pendientes: ${pending.length}`,
    ""
  ];

  if (completed.length) {
    lines.push("Logros destacados:");
    completed.slice(0, 3).forEach((task) => lines.push(`- ${task.title}`));
    lines.push("");
  }

  if (inProgress.length || pending.length) {
    lines.push("Prioridades siguientes:");
    [...inProgress, ...pending].slice(0, 4).forEach((task) => {
      lines.push(`- ${task.title}${task.dueDate ? ` (limite ${formatDate(task.dueDate)})` : ""}`);
    });
    lines.push("");
  }

  if (notes) {
    lines.push("Comentarios del lider:");
    lines.push(notes);
    lines.push("");
  }

  lines.push("Gracias por el trabajo y seguimos atentos al avance.");
  return lines.join("\n");
}

function getEmployees() {
  return state.users.filter((user) => user.role === "empleado");
}

function fillSelect(element, options, placeholder, selectedValue = "") {
  const html = [];

  if (placeholder !== null) {
    html.push(`<option value="">${placeholder}</option>`);
  }

  options.forEach((option) => {
    html.push(`<option value="${escapeAttribute(option.value)}">${escapeHtml(option.label)}</option>`);
  });

  element.innerHTML = html.join("");

  if (selectedValue && options.some((option) => option.value === selectedValue)) {
    element.value = selectedValue;
  } else if (placeholder === null && options.length) {
    element.value = options[0].value;
  }
}

function isManager() {
  return state.user && (state.user.role === "admin" || state.user.role === "lider");
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json"
    },
    credentials: "same-origin",
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};

  if (!response.ok) {
    throw new Error(payload.error || "No se pudo completar la solicitud.");
  }

  return payload;
}

function showFeedback(element, message, success = false) {
  element.textContent = message;
  element.classList.remove("hidden");
  element.style.background = success ? "rgba(138, 214, 179, 0.26)" : "";
  element.style.borderColor = success ? "rgba(138, 214, 179, 0.44)" : "";
  element.style.color = success ? "#124733" : "";
}

function hideFeedback(element) {
  element.classList.add("hidden");
  element.textContent = "";
  element.style.background = "";
  element.style.borderColor = "";
  element.style.color = "";
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (error) {
    console.warn(error);
  }

  const helper = document.createElement("textarea");
  helper.value = text;
  helper.style.position = "absolute";
  helper.style.left = "-9999px";
  document.body.appendChild(helper);
  helper.select();
  const copied = document.execCommand("copy");
  document.body.removeChild(helper);
  return copied;
}

function formatDate(rawDate) {
  return new Date(`${rawDate}T00:00:00`).toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function formatDateTime(rawDateTime) {
  return new Date(rawDateTime).toLocaleString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}
