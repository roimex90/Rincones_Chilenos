(function () {
  "use strict";

  let temporizadorBusqueda = null;
  let usuariosPorId = new Map();

  function formatFecha(valor) {
    if (!valor) return "";
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return "";
    return fecha.toLocaleString("es-CL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function escapar(valor) {
    return window.AdministracionApp
      ? window.AdministracionApp.escapeHtml(valor)
      : String(valor ?? "");
  }

  function renderUsuarios(usuarios) {
    const contenedor = document.getElementById("usuariosList");
    if (!contenedor) return;

    usuariosPorId = new Map(usuarios.map((usuario) => [Number(usuario.id), usuario]));

    if (usuarios.length === 0) {
      contenedor.innerHTML = `<p class="empty-state">No se encontraron usuarios con esa búsqueda.</p>`;
      return;
    }

    contenedor.innerHTML = usuarios.map((usuario) => {
      const nombre = usuario.nombre_completo || usuario.username;
      const rut = usuario.rut || "Sin RUT";
      const esStaff = Boolean(usuario.is_staff);
      const baneado = Boolean(usuario.esta_baneado);
      const estado = baneado
        ? `<span class="badge badge-baneado">Baneado hasta ${escapar(formatFecha(usuario.baneado_hasta))}</span>`
        : `<span class="badge badge-activo">Activo</span>`;
      const motivo = baneado && usuario.motivo_baneo
        ? `<p class="usuario-motivo">Motivo: ${escapar(usuario.motivo_baneo)}</p>`
        : "";
      return `
        <article class="usuario-card">
          <div class="usuario-info">
            <div class="usuario-cabecera">
              <h3>${escapar(nombre)}</h3>
              <span class="usuario-username">@${escapar(usuario.username)}</span>
              ${esStaff ? `<span class="badge badge-staff">Admin</span>` : ""}
              ${estado}
            </div>
            <div class="usuario-datos">
              <span><strong>Correo:</strong> ${escapar(usuario.email || "No disponible")}</span>
              <span><strong>RUT:</strong> ${escapar(rut)}</span>
            </div>
            ${motivo}
          </div>
          <div class="usuario-acciones">
            <button type="button" class="btn btn-outline" data-modificar-usuario="${usuario.id}">Modificar</button>
            <button type="button" class="btn btn-danger" data-eliminar-usuario="${usuario.id}">Eliminar</button>
            ${
              baneado
                ? `<button type="button" class="btn btn-outline" data-desbanear-usuario="${usuario.id}">Quitar baneo</button>`
                : `<button type="button" class="btn btn-danger" data-banear-usuario="${usuario.id}">Banear</button>`
            }
          </div>
        </article>
      `;
    }).join("");
  }

  function actualizarContador(total) {
    const contador = document.getElementById("usuariosCount");
    if (contador) {
      contador.textContent = `${total} usuario${total === 1 ? "" : "s"}`;
    }
  }

  async function cargarUsuarios() {
    const Admin = window.AdministracionApp;
    if (!Admin) return;
    const contenedor = document.getElementById("usuariosList");
    const error = document.getElementById("usuariosError");
    const buscador = document.getElementById("usuariosSearch");
    if (error) error.textContent = "";
    if (contenedor) contenedor.innerHTML = `<p class="lugar-meta">Cargando usuarios...</p>`;

    const params = new URLSearchParams();
    const texto = buscador ? buscador.value.trim() : "";
    if (texto) params.append("q", texto);

    try {
      const res = await Admin.apiFetch(`/administracion/usuarios/?${params.toString()}`);
      const data = await res.json().catch(() => []);
      if (!res.ok) {
        if (error) error.textContent = Admin.textoErrorDesdeDatos(data);
        if (contenedor) contenedor.innerHTML = "";
        return;
      }
      const usuarios = Array.isArray(data) ? data : (data.results || []);
      renderUsuarios(usuarios);
      actualizarContador(usuarios.length);
    } catch {
      if (error) error.textContent = "No se pudo cargar la lista de usuarios.";
      if (contenedor) contenedor.innerHTML = "";
    }
  }

  function abrirEdicion(usuario) {
    const modal = document.getElementById("usuarioModal");
    if (!modal || !usuario) return;
    const set = (id, valor) => {
      const elemento = document.getElementById(id);
      if (elemento) elemento.value = valor ?? "";
    };
    set("usuarioId", usuario.id);
    set("usuarioUsername", usuario.username);
    set("usuarioEmail", usuario.email);
    set("usuarioFirstName", usuario.first_name);
    set("usuarioLastName", usuario.last_name);
    set("usuarioRut", usuario.rut);
    const error = document.getElementById("usuarioError");
    if (error) error.textContent = "";
    const titulo = document.getElementById("usuarioModalTitulo");
    if (titulo) titulo.textContent = `Modificar a ${usuario.username}`;
    modal.classList.remove("hidden");
    const input = document.getElementById("usuarioUsername");
    if (input) input.focus();
  }

  function cerrarEdicion() {
    const modal = document.getElementById("usuarioModal");
    if (modal) modal.classList.add("hidden");
  }

  async function enviarEdicion(evento) {
    evento.preventDefault();
    const Admin = window.AdministracionApp;
    if (!Admin) return;
    const valor = (id) => {
      const elemento = document.getElementById(id);
      return elemento ? elemento.value.trim() : "";
    };
    const id = valor("usuarioId");
    const error = document.getElementById("usuarioError");
    const boton = document.getElementById("usuarioSubmitBtn");
    if (!id) return;
    if (error) error.textContent = "";
    if (boton) boton.disabled = true;

    const payload = {
      username: valor("usuarioUsername"),
      email: valor("usuarioEmail"),
      first_name: valor("usuarioFirstName"),
      last_name: valor("usuarioLastName"),
      rut: valor("usuarioRut"),
    };

    try {
      const res = await Admin.apiFetch(`/administracion/usuarios/${id}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (error) error.textContent = Admin.textoErrorDesdeDatos(data);
        if (boton) boton.disabled = false;
        return;
      }
      cerrarEdicion();
      await cargarUsuarios();
    } catch {
      if (error) error.textContent = "Error de conexión con el servidor.";
      if (boton) boton.disabled = false;
    }
  }

  async function eliminarUsuario(id) {
    const Admin = window.AdministracionApp;
    if (!Admin || !id) return;
    if (!window.confirm("¿Eliminar definitivamente a este usuario? Esta acción no se puede deshacer.")) {
      return;
    }
    try {
      const res = await Admin.apiFetch(`/administracion/usuarios/${id}/`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}));
        alert(Admin.textoErrorDesdeDatos(data));
        return;
      }
      await cargarUsuarios();
    } catch {
      alert("No se pudo eliminar al usuario.");
    }
  }

  async function desbanearUsuario(id) {
    const Admin = window.AdministracionApp;
    if (!Admin || !id) return;
    try {
      const res = await Admin.apiFetch(`/administracion/usuarios/${id}/desbanear/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(Admin.textoErrorDesdeDatos(data));
        return;
      }
      await cargarUsuarios();
    } catch {
      alert("No se pudo quitar el baneo.");
    }
  }

  function init() {
    const Admin = window.AdministracionApp;
    if (!Admin) return;
    if (!Admin.guardiaStaff()) return;

    Admin.registrarCallbackBaneo(() => {
      cargarUsuarios();
    });

    const buscador = document.getElementById("usuariosSearch");
    if (buscador) {
      buscador.addEventListener("input", () => {
        clearTimeout(temporizadorBusqueda);
        temporizadorBusqueda = setTimeout(cargarUsuarios, 300);
      });
    }

    const form = document.getElementById("usuarioForm");
    if (form) form.addEventListener("submit", enviarEdicion);

    document.addEventListener("click", (evento) => {
      const objetivo = evento.target;
      if (!objetivo || typeof objetivo.closest !== "function") return;

      if (objetivo.closest("#closeUsuarioModalBtn") || objetivo.closest("#usuarioCancelBtn")) {
        cerrarEdicion();
        return;
      }

      const modificar = objetivo.closest("[data-modificar-usuario]");
      if (modificar) {
        const usuario = usuariosPorId.get(Number(modificar.dataset.modificarUsuario));
        abrirEdicion(usuario);
        return;
      }

      const eliminar = objetivo.closest("[data-eliminar-usuario]");
      if (eliminar) {
        eliminarUsuario(eliminar.dataset.eliminarUsuario);
        return;
      }

      const banear = objetivo.closest("[data-banear-usuario]");
      if (banear) {
        const usuario = usuariosPorId.get(Number(banear.dataset.banearUsuario));
        Admin.abrirBaneo(
          banear.dataset.banearUsuario,
          usuario ? (usuario.nombre_completo || usuario.username) : "usuario"
        );
        return;
      }

      const desbanear = objetivo.closest("[data-desbanear-usuario]");
      if (desbanear) {
        desbanearUsuario(desbanear.dataset.desbanearUsuario);
      }
    });

    cargarUsuarios();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
