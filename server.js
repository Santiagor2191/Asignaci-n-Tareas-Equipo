const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DATA_FILE = path.join(DATA_DIR, "app-data.json");
const sessions = new Map();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png"
};

ensureDataFile();

const server = http.createServer(async (request, response) => {
  try {
    const requestUrl = new URL(request.url, `http://${request.headers.host}`);

    if (requestUrl.pathname.startsWith("/api/")) {
      await handleApi(request, response, requestUrl);
      return;
    }

    await serveStatic(requestUrl.pathname, response);
  } catch (error) {
    console.error(error);
    sendJson(response, error.statusCode || 500, {
      error: error.exposeMessage || (error.statusCode ? error.message : "Error interno del servidor.")
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Servidor activo en http://127.0.0.1:${PORT}`);
  getLocalIPv4Addresses().forEach((address) => {
    console.log(`Disponible en red local en http://${address}:${PORT}`);
  });
});

async function handleApi(request, response, requestUrl) {
  const db = readDatabase();
  const session = getSession(request, db);

  if (request.method === "GET" && requestUrl.pathname === "/api/health") {
    sendJson(response, 200, { ok: true, now: new Date().toISOString() });
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/login") {
    const body = await readBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const user = db.users.find((item) => item.email.toLowerCase() === email && item.active);

    if (!user || !verifyPassword(password, user)) {
      sendJson(response, 401, { error: "Credenciales invalidas." });
      return;
    }

    const token = crypto.randomUUID();
    sessions.set(token, user.id);
    setCookie(response, token);
    sendJson(response, 200, { user: sanitizeUser(user) });
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/logout") {
    const cookies = parseCookies(request.headers.cookie || "");
    if (cookies.sessionToken) {
      sessions.delete(cookies.sessionToken);
    }

    clearCookie(response);
    sendJson(response, 200, { ok: true });
    return;
  }

  if (!session) {
    sendJson(response, 401, { error: "Sesion no valida." });
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/session") {
    sendJson(response, 200, { user: sanitizeUser(session) });
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/bootstrap") {
    sendJson(response, 200, buildBootstrapPayload(db, session));
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/users") {
    const users = visibleUsersFor(session, db).map(sanitizeUser);
    sendJson(response, 200, { users });
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/users") {
    ensureRole(session, ["admin", "lider"]);
    const body = await readBody(request);
    const role = session.role === "admin" ? body.role || "empleado" : "empleado";
    const nextUser = createUserRecord(body, role);

    if (db.users.some((item) => item.email.toLowerCase() === nextUser.email.toLowerCase())) {
      sendJson(response, 409, { error: "Ya existe un usuario con ese email." });
      return;
    }

    db.users.unshift(nextUser);
    writeDatabase(db);
    sendJson(response, 201, { user: sanitizeUser(nextUser) });
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/tasks") {
    sendJson(response, 200, { tasks: visibleTasksFor(session, db) });
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/tasks") {
    ensureRole(session, ["admin", "lider"]);
    const body = await readBody(request);

    if (!db.users.some((user) => user.id === body.assigneeId && user.role === "empleado")) {
      sendJson(response, 400, { error: "Selecciona un empleado valido para la tarea." });
      return;
    }

    const task = {
      id: crypto.randomUUID(),
      title: String(body.title || "").trim(),
      description: String(body.description || "").trim(),
      assigneeId: String(body.assigneeId || ""),
      priority: String(body.priority || "Media"),
      dueDate: String(body.dueDate || ""),
      status: String(body.status || "Pendiente"),
      createdAt: new Date().toISOString(),
      createdBy: session.id
    };

    if (!task.title || !task.assigneeId) {
      sendJson(response, 400, { error: "Faltan datos de la tarea." });
      return;
    }

    db.tasks.unshift(task);
    writeDatabase(db);
    sendJson(response, 201, { task });
    return;
  }

  if (requestUrl.pathname.startsWith("/api/tasks/") && request.method === "PATCH") {
    const taskId = requestUrl.pathname.split("/").pop();
    const task = db.tasks.find((item) => item.id === taskId);

    if (!task) {
      sendJson(response, 404, { error: "Tarea no encontrada." });
      return;
    }

    const body = await readBody(request);
    const canManage = ["admin", "lider"].includes(session.role);
    const isOwner = task.assigneeId === session.id;

    if (!canManage && !isOwner) {
      sendJson(response, 403, { error: "No tienes permiso para editar esta tarea." });
      return;
    }

    task.status = String(body.status || task.status);

    if (canManage) {
      task.title = String(body.title || task.title).trim();
      task.description = String(body.description ?? task.description).trim();
      task.priority = String(body.priority || task.priority);
      task.dueDate = String(body.dueDate ?? task.dueDate);
      if (body.assigneeId && db.users.some((user) => user.id === body.assigneeId && user.role === "empleado")) {
        task.assigneeId = body.assigneeId;
      }
    }

    writeDatabase(db);
    sendJson(response, 200, { task });
    return;
  }

  if (requestUrl.pathname.startsWith("/api/tasks/") && request.method === "DELETE") {
    ensureRole(session, ["admin", "lider"]);
    const taskId = requestUrl.pathname.split("/").pop();
    const previousLength = db.tasks.length;
    db.tasks = db.tasks.filter((item) => item.id !== taskId);

    if (db.tasks.length === previousLength) {
      sendJson(response, 404, { error: "Tarea no encontrada." });
      return;
    }

    writeDatabase(db);
    sendJson(response, 200, { ok: true });
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/reports") {
    sendJson(response, 200, { reports: visibleReportsFor(session, db) });
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/reports") {
    ensureRole(session, ["admin", "lider"]);
    const body = await readBody(request);

    if (!db.users.some((user) => user.id === body.userId && user.role === "empleado")) {
      sendJson(response, 400, { error: "Selecciona un empleado valido para el reporte." });
      return;
    }

    const report = {
      id: crypto.randomUUID(),
      userId: String(body.userId || ""),
      period: String(body.period || "Periodo actual").trim(),
      notes: String(body.notes || "").trim(),
      preview: String(body.preview || "").trim(),
      createdAt: new Date().toISOString(),
      createdBy: session.id
    };

    if (!report.userId || !report.preview) {
      sendJson(response, 400, { error: "No se pudo guardar el reporte." });
      return;
    }

    db.reports.unshift(report);
    writeDatabase(db);
    sendJson(response, 201, { report });
    return;
  }

  sendJson(response, 404, { error: "Ruta no encontrada." });
}

async function serveStatic(requestPath, response) {
  const normalizedPath = requestPath === "/" ? "index.html" : requestPath.replace(/^[/\\]+/, "");
  const safePath = path.normalize(normalizedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(ROOT, safePath);

  if (!filePath.startsWith(ROOT)) {
    sendText(response, 403, "Acceso denegado.");
    return;
  }

  try {
    const fileBuffer = await fs.promises.readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[extension] || "application/octet-stream"
    });
    response.end(fileBuffer);
  } catch (error) {
    sendText(response, 404, "Archivo no encontrado.");
  }
}

function buildBootstrapPayload(db, user) {
  const visibleTasks = visibleTasksFor(user, db);
  const visibleReports = visibleReportsFor(user, db);
  const visibleUsers = visibleUsersFor(user, db).map(sanitizeUser);
  const completedTasks = visibleTasks.filter((task) => task.status === "Completada").length;
  const inProgressTasks = visibleTasks.filter((task) => task.status === "En progreso").length;
  const completionRate = visibleTasks.length ? Math.round((completedTasks / visibleTasks.length) * 100) : 0;

  return {
    user: sanitizeUser(user),
    users: visibleUsers,
    tasks: visibleTasks,
    reports: visibleReports,
    summary: {
      totalTasks: visibleTasks.length,
      completedTasks,
      inProgressTasks,
      employeeCount: db.users.filter((item) => item.role === "empleado" && item.active).length,
      completionRate
    }
  };
}

function visibleUsersFor(user, db) {
  if (user.role === "admin" || user.role === "lider") {
    return db.users.filter((item) => item.active);
  }

  return db.users.filter((item) => item.id === user.id);
}

function visibleTasksFor(user, db) {
  if (user.role === "admin" || user.role === "lider") {
    return db.tasks;
  }

  return db.tasks.filter((task) => task.assigneeId === user.id);
}

function visibleReportsFor(user, db) {
  if (user.role === "admin" || user.role === "lider") {
    return db.reports;
  }

  return db.reports.filter((report) => report.userId === user.id);
}

function createUserRecord(body, role) {
  const name = String(body.name || "").trim();
  const title = String(body.title || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const password = String(body.password || "Cambio123");

  if (!name || !email) {
    const error = new Error("Datos invalidos del usuario.");
    error.statusCode = 400;
    throw error;
  }

  const { hash, salt } = hashPassword(password);
  return {
    id: crypto.randomUUID(),
    name,
    title,
    email,
    phone,
    role,
    active: true,
    passwordHash: hash,
    passwordSalt: salt
  };
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, "sha512").toString("hex");
  return { hash, salt };
}

function verifyPassword(password, user) {
  const { hash } = hashPassword(password, user.passwordSalt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(user.passwordHash, "hex"));
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    title: user.title,
    phone: user.phone,
    role: user.role,
    active: user.active
  };
}

function getSession(request, db) {
  const cookies = parseCookies(request.headers.cookie || "");
  const userId = sessions.get(cookies.sessionToken);
  if (!userId) {
    return null;
  }

  return db.users.find((user) => user.id === userId && user.active) || null;
}

function parseCookies(cookieHeader) {
  return cookieHeader
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .reduce((accumulator, entry) => {
      const [key, ...value] = entry.split("=");
      accumulator[key] = decodeURIComponent(value.join("="));
      return accumulator;
    }, {});
}

function setCookie(response, token) {
  response.setHeader("Set-Cookie", `sessionToken=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=86400`);
}

function clearCookie(response) {
  response.setHeader("Set-Cookie", "sessionToken=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
}

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(body);
}

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8"
  });
  response.end(message);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";

    request.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        request.destroy();
        reject(new Error("Solicitud demasiado grande."));
      }
    });

    request.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("JSON invalido."));
      }
    });

    request.on("error", reject);
  });
}

function ensureRole(user, allowedRoles) {
  if (!allowedRoles.includes(user.role)) {
    const error = new Error("No autorizado.");
    error.statusCode = 403;
    error.exposeMessage = "No tienes permisos para esta accion.";
    throw error;
  }
}

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(DATA_FILE)) {
    return;
  }

  const admin = seedUser("Ana Torres", "Directora general", "admin@empresa.com", "3001111111", "admin123", "admin");
  const leader = seedUser("Carlos Ruiz", "Lider de operaciones", "lider@empresa.com", "3002222222", "lider123", "lider");
  const employeeA = seedUser("Laura Perez", "Ventas", "laura@empresa.com", "3003333333", "empleado123", "empleado");
  const employeeB = seedUser("Miguel Soto", "Operaciones", "miguel@empresa.com", "3004444444", "empleado123", "empleado");

  const seedData = {
    users: [admin, leader, employeeA, employeeB],
    tasks: [
      {
        id: crypto.randomUUID(),
        title: "Actualizar seguimiento de clientes",
        description: "Priorizar clientes con respuesta pendiente y registrar avances comerciales.",
        assigneeId: employeeA.id,
        priority: "Alta",
        dueDate: datePlusDays(2),
        status: "En progreso",
        createdAt: new Date().toISOString(),
        createdBy: leader.id
      },
      {
        id: crypto.randomUUID(),
        title: "Revisar inventario semanal",
        description: "Confirmar variaciones y reportar faltantes criticos del cierre semanal.",
        assigneeId: employeeB.id,
        priority: "Media",
        dueDate: datePlusDays(4),
        status: "Pendiente",
        createdAt: new Date().toISOString(),
        createdBy: leader.id
      }
    ],
    reports: [
      {
        id: crypto.randomUUID(),
        userId: employeeA.id,
        period: "Semana actual",
        notes: "Buen ritmo comercial y seguimiento oportuno.",
        preview: "Hola Laura Perez,\n\nReporte de seguimiento: Semana actual.\n\nResumen de tareas:\n- Completadas: 0\n- En progreso: 1\n- Pendientes: 0\n\nPrioridades siguientes:\n- Actualizar seguimiento de clientes\n\nComentarios del lider:\nBuen ritmo comercial y seguimiento oportuno.\n\nGracias por el trabajo y seguimos atentos al avance.",
        createdAt: new Date().toISOString(),
        createdBy: leader.id
      }
    ]
  };

  fs.writeFileSync(DATA_FILE, JSON.stringify(seedData, null, 2), "utf8");
}

function readDatabase() {
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function writeDatabase(db) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), "utf8");
}

function seedUser(name, title, email, phone, password, role) {
  const { hash, salt } = hashPassword(password);
  return {
    id: crypto.randomUUID(),
    name,
    title,
    email,
    phone,
    role,
    active: true,
    passwordHash: hash,
    passwordSalt: salt
  };
}

function datePlusDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function getLocalIPv4Addresses() {
  const interfaces = os.networkInterfaces();
  return Object.values(interfaces)
    .flat()
    .filter((details) => details && details.family === "IPv4" && !details.internal)
    .map((details) => details.address);
}
