(function () {
  "use strict";

  function init() {
    const Admin = window.AdministracionApp;
    if (!Admin) return;
    if (!Admin.guardiaStaff()) return;

    Admin.registrarCallbackBaneo(() => {
      if (window.LugaresApp && window.LugaresApp.recargarResenas) {
        window.LugaresApp.recargarResenas();
      }
    });

    document.addEventListener("click", async (evento) => {
      const objetivo = evento.target;
      if (!objetivo || typeof objetivo.closest !== "function") return;

      const botonEliminar = objetivo.closest("[data-eliminar-resena]");
      if (botonEliminar) {
        evento.preventDefault();
        evento.stopPropagation();
        const id = botonEliminar.dataset.eliminarResena;
        if (!id || !window.confirm("¿Eliminar esta reseña? Esta acción no se puede deshacer.")) {
          return;
        }
        botonEliminar.disabled = true;
        try {
          const res = await Admin.apiFetch(`/administracion/resenas/${id}/`, { method: "DELETE" });
          if (!res.ok && res.status !== 204) {
            const data = await res.json().catch(() => ({}));
            alert(Admin.textoErrorDesdeDatos(data));
            botonEliminar.disabled = false;
            return;
          }
          if (window.LugaresApp && window.LugaresApp.recargarResenas) {
            window.LugaresApp.recargarResenas();
          }
        } catch {
          alert("No se pudo eliminar la reseña.");
          botonEliminar.disabled = false;
        }
        return;
      }

      const botonBanear = objetivo.closest("[data-banear-resena]");
      if (botonBanear) {
        evento.preventDefault();
        evento.stopPropagation();
        Admin.abrirBaneo(
          botonBanear.dataset.usuarioId,
          botonBanear.dataset.username || "usuario",
          botonBanear.dataset.banearResena
        );
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
