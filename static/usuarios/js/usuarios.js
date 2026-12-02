(function () {
  "use strict";

  const API_BASE = "/api";
  let authMode = "login";

  function escapeHtml(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, (caracter) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[caracter]);
  }

  function getAccessToken() {
    return localStorage.getItem("access_token");
  }

  function getUsername() {
    return localStorage.getItem("username");
  }

  function getIsStaff() {
    return localStorage.getItem("is_staff") === "true";
  }

  function textoErrorDesdeDatos(data) {
    if (typeof data === "string") return data;
    if (!data || typeof data !== "object") return "Revisa los datos ingresados.";
    const primerValor = Object.values(data)[0];
    if (Array.isArray(primerValor)) return primerValor.join(" ");
    if (primerValor && typeof primerValor === "object") return textoErrorDesdeDatos(primerValor);
    if (typeof primerValor === "string") return primerValor;
    return "Revisa los datos ingresados.";
  }

  function destinoSeguro(valor) {
    if (!valor || typeof valor !== "string") return null;
    if (!valor.startsWith("/") || valor.startsWith("//")) return null;
    return valor;
  }

  function destinoDesdeQuery() {
    const parametros = new URLSearchParams(window.location.search);
    return destinoSeguro(parametros.get("next"));
  }

  function destinoInicial(isStaff) {
    return destinoDesdeQuery() || (isStaff ? "/administracion/" : "/");
  }

  function notificarCambio() {
    window.dispatchEvent(new CustomEvent("usuarios:changed"));
  }

  function setSession(access, refresh, username, datos = {}, destino = null) {
    localStorage.setItem("access_token", access);
    localStorage.setItem("refresh_token", refresh);
    localStorage.setItem("username", username);
    localStorage.setItem("is_staff", datos.is_staff ? "true" : "false");
    if (datos.email) localStorage.setItem("email", datos.email);
    if (datos.first_name) localStorage.setItem("first_name", datos.first_name);
    if (datos.last_name) localStorage.setItem("last_name", datos.last_name);
    if (datos.rut) {
      localStorage.setItem("rut", datos.rut);
    } else if (datos.rut === "") {
      localStorage.removeItem("rut");
    }
    localStorage.setItem("total_visitados", "0");
    localStorage.setItem("total_favoritos", "0");
    renderAuthUI();
    renderDashboard();
    notificarCambio();
    if (destino) window.location.assign(destino);
  }

  function clearSession() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("username");
    localStorage.removeItem("is_staff");
    localStorage.removeItem("email");
    localStorage.removeItem("first_name");
    localStorage.removeItem("last_name");
    localStorage.removeItem("rut");
    localStorage.removeItem("total_visitados");
    localStorage.removeItem("total_favoritos");
    renderAuthUI();
    renderDashboard();
    notificarCambio();
  }

  function irAIngresar() {
    const actual = window.location.pathname + window.location.search + window.location.hash;
    window.location.assign(`/ingresar/?next=${encodeURIComponent(actual)}`);
  }

  function toggleElemento(id, visible) {
    const elemento = document.getElementById(id);
    if (elemento) elemento.classList.toggle("hidden", !visible);
  }

  function configurarCampoAuth(idInput, visible, requerido) {
    const input = document.getElementById(idInput);
    if (!input) return;
    const grupo = input.closest(".form-group");
    if (grupo) grupo.classList.toggle("hidden", !visible);
    input.required = visible && requerido;
  }

  function actualizarBarraContrasena() {
    const input = document.getElementById("authPassword");
    const barra = document.getElementById("passwordStrengthBar");
    const texto = document.getElementById("passwordStrengthText");
    if (!input || !barra) return;

    const valor = input.value;
    barra.className = "password-strength-bar";
    barra.style.width = "0%";
    if (texto) texto.textContent = "";
    if (!valor) return;

    const tipos = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((expresion) => expresion.test(valor)).length;
    let nivel = "rojo";
    let ancho = "33%";
    let etiqueta = "Débil";
    if (valor.length >= 8 && tipos >= 2) {
      nivel = "amarillo";
      ancho = "66%";
      etiqueta = "Media";
    }
    if (valor.length >= 10 && tipos >= 3) {
      nivel = "verde";
      ancho = "100%";
      etiqueta = "Fuerte";
    }
    barra.classList.add(`strength-${nivel}`);
    barra.style.width = ancho;
    if (texto) texto.textContent = etiqueta;
  }

  function actualizarLinksAlternos() {
    const parametros = new URLSearchParams(window.location.search);
    const siguiente = parametros.get("next");
    document.querySelectorAll("[data-auth-alterno]").forEach((enlace) => {
      const ruta = enlace.dataset.authAlterno;
      enlace.href = siguiente ? `${ruta}?next=${encodeURIComponent(siguiente)}` : ruta;
    });
  }

  function prepararPaginaAuth() {
    const cuerpo = document.body;
    if (!cuerpo || cuerpo.dataset.page !== "auth") return;
    authMode = cuerpo.dataset.authMode === "register" ? "register" : "login";
    const esRegistro = authMode === "register";

    configurarCampoAuth("authEmail", esRegistro, true);
    configurarCampoAuth("authRut", esRegistro, false);
    configurarCampoAuth("authFirstName", esRegistro, true);
    configurarCampoAuth("authLastName", esRegistro, true);
    configurarCampoAuth("authPasswordConfirmation", esRegistro, true);
    toggleElemento("authNombreRow", esRegistro);
    toggleElemento("authStrengthGroup", esRegistro);

    const titulo = document.getElementById("authTitulo");
    const boton = document.getElementById("authSubmitBtn");
    const etiquetaUsuario = document.getElementById("authUsernameLabel");
    const usuario = document.getElementById("authUsername");
    const password = document.getElementById("authPassword");
    if (titulo) titulo.textContent = esRegistro ? "Crear cuenta" : "Iniciar sesión";
    if (boton) boton.textContent = esRegistro ? "Registrarse" : "Entrar";
    if (etiquetaUsuario) etiquetaUsuario.textContent = esRegistro ? "Nombre de usuario" : "Usuario o correo";
    if (usuario) usuario.placeholder = esRegistro ? "Ej. juanperez" : "Usuario o correo registrado";
    if (password) password.autocomplete = esRegistro ? "new-password" : "current-password";
    document.title = esRegistro ? "Registro — Rincones Chilenos" : "Iniciar sesión — Rincones Chilenos";
    actualizarBarraContrasena();
    actualizarLinksAlternos();
  }

  function renderAuthUI() {
    const authActions = document.getElementById("authActions");
    const userStatus = document.getElementById("sidebarUserStatus");
    const username = getUsername();

    document.querySelectorAll("[data-admin-only]").forEach((elemento) => {
      elemento.classList.toggle("hidden", !getIsStaff());
    });
    if (!authActions) return;

    if (getAccessToken() && username) {
      if (userStatus) userStatus.textContent = `Sesión: ${username}`;
      authActions.innerHTML = `
        <a class="lugar-meta" href="/mi-cuenta/">@${escapeHtml(username)}</a>
        <button id="logoutBtn" class="btn btn-outline">Cerrar sesión</button>
      `;
    } else {
      if (userStatus) userStatus.textContent = "Sesión: Invitado";
      authActions.innerHTML = `
        <a id="openLoginBtn" class="btn btn-outline" href="/ingresar/">Iniciar sesión</a>
        <a id="openRegisterBtn" class="btn btn-primary" href="/registrarse/">Registro</a>
      `;
    }
  }

  function renderDashboard(perfil = null) {
    const nombre = document.getElementById("dashboardNombre");
    if (!nombre) return;

    const texto = (id, contenido) => {
      const elemento = document.getElementById(id);
      if (elemento) elemento.textContent = contenido;
    };
    const completo = perfil
      ? [perfil.first_name, perfil.last_name].filter(Boolean).join(" ") || perfil.username
      : [localStorage.getItem("first_name"), localStorage.getItem("last_name")]
        .filter(Boolean).join(" ") || getUsername();
    const rut = (perfil && perfil.rut) || localStorage.getItem("rut");
    const totalVisitados = perfil
      ? perfil.total_visitados ?? (perfil.visitados || []).length
      : Number(localStorage.getItem("total_visitados")) || 0;
    const totalFavoritos = perfil
      ? perfil.total_favoritos ?? (perfil.favoritos || []).length
      : Number(localStorage.getItem("total_favoritos")) || 0;

    texto("dashboardNombre", `Hola, ${completo}`);
    texto("dashboardUsuario", perfil ? perfil.username : getUsername());
    texto("dashboardEmail", (perfil ? perfil.email : localStorage.getItem("email")) || "No disponible");
    texto("dashboardRut", rut || "Sin RUT registrado");
    texto("dashboardVisitados", String(totalVisitados));
    texto("dashboardFavoritos", String(totalFavoritos));
    const admin = document.getElementById("dashboardAdmin");
    if (admin) admin.classList.toggle("hidden", !getIsStaff());
  }

  function renderInfoSection(perfil = null) {
    const invitado = document.getElementById("infoInvitado");
    const usuario = document.getElementById("infoUsuario");
    if (!invitado || !usuario) return;

    const conectado = Boolean(getAccessToken() && getUsername());
    invitado.classList.toggle("hidden", conectado);
    usuario.classList.toggle("hidden", !conectado);
    if (!conectado) return;

    const texto = (id, contenido) => {
      const elemento = document.getElementById(id);
      if (elemento) elemento.textContent = contenido;
    };
    const completo = perfil
      ? [perfil.first_name, perfil.last_name].filter(Boolean).join(" ") || perfil.username
      : [localStorage.getItem("first_name"), localStorage.getItem("last_name")]
        .filter(Boolean).join(" ") || getUsername();
    const rut = (perfil && perfil.rut) || localStorage.getItem("rut");
    const visitados = perfil ? (perfil.visitados || []) : [];
    const favoritos = perfil ? (perfil.favoritos || []) : [];
    const totalVisitados = perfil
      ? perfil.total_visitados ?? visitados.length
      : Number(localStorage.getItem("total_visitados")) || 0;
    const totalFavoritos = perfil
      ? perfil.total_favoritos ?? favoritos.length
      : Number(localStorage.getItem("total_favoritos")) || 0;

    texto("infoUsuarioNombre", `Hola, ${completo}`);
    texto("infoUsuarioRut", rut || "Sin RUT registrado");
    texto("infoUsuarioVisitadosCount", String(totalVisitados));
    texto("infoUsuarioFavoritosCount", String(totalFavoritos));

    const listaVisitados = document.getElementById("infoUsuarioVisitadosLista");
    if (listaVisitados) {
      listaVisitados.innerHTML = visitados.length === 0
        ? `<span class="info-vacio">Todavía no has marcado lugares visitados.</span>`
        : visitados.map((lugar) => (
          `<span class="info-chip">${escapeHtml(lugar.nombre)}</span>`
        )).join("");
    }

    const listaFavoritos = document.getElementById("infoUsuarioFavoritosLista");
    if (listaFavoritos) {
      listaFavoritos.innerHTML = favoritos.length === 0
        ? `<span class="info-vacio">Todavía no tienes lugares favoritos.</span>`
        : favoritos.map((lugar) => (
          `<span class="info-chip">${escapeHtml(lugar.nombre)}</span>`
        )).join("");
    }
  }

  async function cargarPerfil() {
    if (!getAccessToken() || !getUsername()) {
      renderInfoSection(null);
      renderDashboard();
      return null;
    }
    try {
      const res = await fetch(`${API_BASE}/auth/perfil/`, {
        headers: { Authorization: `Bearer ${getAccessToken()}` },
      });
      if (res.status === 401) {
        clearSession();
        return null;
      }
      if (!res.ok) return null;
      const data = await res.json();
      if (data.rut) localStorage.setItem("rut", data.rut);
      if (data.first_name) localStorage.setItem("first_name", data.first_name);
      if (data.last_name) localStorage.setItem("last_name", data.last_name);
      if (data.email) localStorage.setItem("email", data.email);
      localStorage.setItem("total_visitados", String(data.total_visitados || 0));
      localStorage.setItem("total_favoritos", String(data.total_favoritos || 0));
      renderInfoSection(data);
      renderDashboard(data);
      return data;
    } catch {
      return null;
    }
  }

  async function enviarAuth(evento) {
    evento.preventDefault();
    const authError = document.getElementById("authError");
    if (authError) authError.textContent = "";
    const valor = (id) => {
      const elemento = document.getElementById(id);
      return elemento ? elemento.value.trim() : "";
    };
    const username = valor("authUsername");
    const password = document.getElementById("authPassword")
      ? document.getElementById("authPassword").value
      : "";

    const fallar = (mensaje) => {
      if (authError) authError.textContent = mensaje;
    };

    try {
      if (authMode === "register") {
        const password_confirmation = document.getElementById("authPasswordConfirmation")
          ? document.getElementById("authPasswordConfirmation").value
          : "";
        if (password !== password_confirmation) {
          fallar("Las contraseñas no coinciden.");
          return;
        }
        const regRes = await fetch(`${API_BASE}/auth/registro/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username,
            email: valor("authEmail").toLowerCase(),
            rut: valor("authRut"),
            first_name: valor("authFirstName"),
            last_name: valor("authLastName"),
            password,
            password_confirmation,
          }),
        });
        if (!regRes.ok) {
          fallar(textoErrorDesdeDatos(await regRes.json().catch(() => null)));
          return;
        }
      }

      const tokenRes = await fetch(`${API_BASE}/auth/token/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok) {
        fallar(tokenData.detail || "Credenciales inválidas.");
        return;
      }

      setSession(
        tokenData.access,
        tokenData.refresh,
        tokenData.username || username,
        tokenData,
        destinoInicial(Boolean(tokenData.is_staff))
      );
    } catch {
      fallar("Error de conexión con el servidor.");
    }
  }

  function init() {
    document.addEventListener("click", (evento) => {
      const objetivo = evento.target;
      if (!objetivo || typeof objetivo.closest !== "function") return;
      if (objetivo.closest("#logoutBtn")) {
        clearSession();
        if (["dashboard", "admin-index", "admin-usuarios"].includes(document.body.dataset.page)) {
          window.location.assign("/");
        }
      }
    });

    const authForm = document.getElementById("authForm");
    if (authForm) authForm.addEventListener("submit", enviarAuth);
    const passwordInput = document.getElementById("authPassword");
    if (passwordInput) passwordInput.addEventListener("input", actualizarBarraContrasena);

    const cuerpo = document.body;
    if (cuerpo && cuerpo.dataset.page === "auth") {
      if (getAccessToken() && getUsername()) {
        window.location.replace(destinoInicial(getIsStaff()));
        return;
      }
      prepararPaginaAuth();
      return;
    }

    if (cuerpo && cuerpo.dataset.page === "dashboard" && (!getAccessToken() || !getUsername())) {
      window.location.replace("/ingresar/?next=%2Fmi-cuenta%2F");
      return;
    }
    renderAuthUI();
    renderDashboard();
    renderInfoSection();
    if (getAccessToken() && getUsername()) cargarPerfil();

    window.addEventListener("usuarios:changed", () => {
      renderInfoSection();
      if (getAccessToken() && getUsername()) cargarPerfil();
    });
  }

  window.UsuariosApp = {
    getAccessToken,
    getUsername,
    getIsStaff,
    setSession,
    clearSession,
    irAIngresar,
    abrirModal: irAIngresar,
    renderAuthUI,
    renderDashboard,
    renderInfoSection,
    cargarPerfil,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
