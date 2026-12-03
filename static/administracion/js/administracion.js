(function () {
  "use strict";

  const API_BASE = "/api";
  let callbacksBaneo = [];

  function escapeHtml(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, (caracter) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[caracter]);
  }

  function textoErrorDesdeDatos(data) {
    if (typeof data === "string") return data;
    if (!data || typeof data !== "object") return "Ocurrió un error inesperado.";
    if (typeof data.error === "string") return data.error;
    if (typeof data.detail === "string") return data.detail;
    const primerValor = Object.values(data)[0];
    if (Array.isArray(primerValor)) return primerValor.join(" ");
    if (primerValor && typeof primerValor === "object") return textoErrorDesdeDatos(primerValor);
    if (typeof primerValor === "string") return primerValor;
    return "Ocurrió un error inesperado.";
  }

  function getAccessToken() {
    return window.UsuariosApp
      ? window.UsuariosApp.getAccessToken()
      : localStorage.getItem("access_token");
  }

  function getIsStaff() {
    return window.UsuariosApp
      ? window.UsuariosApp.getIsStaff()
      : localStorage.getItem("is_staff") === "true";
  }

  function guardiaStaff() {
    if (!getAccessToken()) {
      window.location.replace(
        `/ingresar/?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
      );
      return false;
    }
    if (!getIsStaff()) {
      window.location.replace("/");
      return false;
    }
    return true;
  }

  async function apiFetch(ruta, opciones = {}) {
    const headers = Object.assign({}, opciones.headers || {});
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}${ruta}`, Object.assign({}, opciones, { headers }));
    if (res.status === 401) {
      if (window.UsuariosApp) window.UsuariosApp.clearSession();
      guardiaStaff();
    }
    return res;
  }

  function registrarCallbackBaneo(callback) {
    if (typeof callback === "function") callbacksBaneo.push(callback);
  }

  function abrirBaneo(usuarioId, username, resenaId = "") {
    const modal = document.getElementById("baneoModal");
    if (!modal) return;
    const idInput = document.getElementById("baneoUsuarioId");
    const resenaInput = document.getElementById("baneoResenaId");
    const nombre = document.getElementById("baneoUsuario");
    const motivo = document.getElementById("baneoMotivo");
    const dias = document.getElementById("baneoDias");
    const error = document.getElementById("baneoError");
    const boton = document.getElementById("baneoSubmitBtn");
    if (idInput) idInput.value = String(usuarioId || "");
    if (resenaInput) resenaInput.value = String(resenaId || "");
    if (nombre) nombre.textContent = username || "usuario";
    if (motivo) motivo.value = "";
    if (dias) dias.value = "7";
    if (error) error.textContent = "";
    if (boton) boton.disabled = false;
    modal.classList.remove("hidden");
    if (motivo) motivo.focus();
  }

  function cerrarBaneo() {
    const modal = document.getElementById("baneoModal");
    if (modal) modal.classList.add("hidden");
    const resenaInput = document.getElementById("baneoResenaId");
    if (resenaInput) resenaInput.value = "";
  }

  async function enviarBaneo(evento) {
    evento.preventDefault();
    const idInput = document.getElementById("baneoUsuarioId");
    const resenaInput = document.getElementById("baneoResenaId");
    const motivoInput = document.getElementById("baneoMotivo");
    const diasInput = document.getElementById("baneoDias");
    const error = document.getElementById("baneoError");
    const boton = document.getElementById("baneoSubmitBtn");
    const usuarioId = idInput ? idInput.value : "";
    const resenaId = resenaInput ? resenaInput.value : "";
    const motivo = motivoInput ? motivoInput.value.trim() : "";
    const dias = diasInput ? Number(diasInput.value) : 0;

    const fallar = (mensaje) => {
      if (error) error.textContent = mensaje;
    };

    if (!usuarioId) return fallar("No se identificó al usuario a banear.");
    if (!motivo) return fallar("Escribe el motivo del baneo.");
    if (!Number.isFinite(dias) || dias < 1) return fallar("Ingresa una cantidad de días válida.");

    if (error) error.textContent = "";
    if (boton) boton.disabled = true;

    try {
      const res = await apiFetch(`/administracion/usuarios/${usuarioId}/banear/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo, dias, resena_id: resenaId || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        fallar(textoErrorDesdeDatos(data));
        if (boton) boton.disabled = false;
        return;
      }
      cerrarBaneo();
      callbacksBaneo.forEach((callback) => {
        try {
          callback(data);
        } catch {
          return;
        }
      });
    } catch {
      fallar("Error de conexión con el servidor.");
      if (boton) boton.disabled = false;
    }
  }

  function init() {
    const form = document.getElementById("baneoForm");
    if (form) form.addEventListener("submit", enviarBaneo);

    document.addEventListener("click", (evento) => {
      const objetivo = evento.target;
      if (!objetivo || typeof objetivo.closest !== "function") return;
      if (objetivo.closest("#closeBaneoModalBtn") || objetivo.closest("#baneoCancelBtn")) {
        cerrarBaneo();
      }
    });
  }

  window.AdministracionApp = {
    API_BASE,
    escapeHtml,
    textoErrorDesdeDatos,
    getAccessToken,
    getIsStaff,
    guardiaStaff,
    apiFetch,
    registrarCallbackBaneo,
    abrirBaneo,
    cerrarBaneo,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
