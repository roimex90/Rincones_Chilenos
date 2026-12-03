(function () {
  "use strict";

  const API_BASE = "/api";
  const CENTRO_INICIAL = { latitud: -33.4489, longitud: -70.6693 };

  let mapInstance = null;
  let markers = [];
  let markerSeleccion = null;
  let tokenMapa = 0;
  let tokenLista = 0;
  let tokenRenderLista = 0;
  let firmaLista = null;
  let controladorLista = null;
  let controladorMapa = null;
  let temporizadorMapaDetenido = null;
  let temporizadorBusquedaLocal = null;
  let ignorarMovimientoMapa = false;
  let lugarSeleccionado = null;
  let lugarResenado = null;
  let lugaresGeo = [];
  let lugaresLocales = [];
  let lugaresVistos = [];
  let vistosCargados = false;
  let lugaresAdmin = [];
  let adminListaCargada = false;

  const CLAVE_VISTOS_LEGADO = "rincones:lugaresVistos:v1";
  const idsPorPlaceId = new Map();
  const sugerenciasZonas = { region: {}, comuna: {} };
  const seleccionesZonas = { region: null, comuna: null };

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
    if (!data || typeof data !== "object") return "Revisa los datos ingresados.";
    const primerValor = Object.values(data)[0];
    if (Array.isArray(primerValor)) return primerValor.join(" ");
    if (primerValor && typeof primerValor === "object") return textoErrorDesdeDatos(primerValor);
    if (typeof primerValor === "string") return primerValor;
    return "Revisa los datos ingresados.";
  }

  function estrellas(valor) {
    const numero = Math.max(0, Math.min(5, Number(valor) || 0));
    const etiqueta = `${numero.toLocaleString("es-CL", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} de 5`;
    const dibujo = Array.from({ length: 5 }, (_, indice) => {
      const ancho = Math.max(0, Math.min(100, Math.round((numero - indice) * 100)));
      return `<span class="estrella-display"><span class="estrella-base" aria-hidden="true">★</span><span class="estrella-relleno" style="width:${ancho}%" aria-hidden="true">★</span></span>`;
    }).join("");
    return `<span class="estrellas-display" aria-label="${etiqueta}">${dibujo}</span>`;
  }

  function textoCalificacion(valor) {
    const numero = Number(valor) || 0;
    return `${numero.toLocaleString("es-CL", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} / 5`;
  }

  function pintarEstrellasInput(valor) {
    const grupo = document.getElementById("resenaCalificacion");
    if (!grupo) return;
    const numero = Math.max(0, Math.min(5, Number(valor) || 0));
    grupo.dataset.valor = String(numero);
    grupo.querySelectorAll(".estrella").forEach((estrella, indice) => {
      const relleno = estrella.querySelector(".estrella-relleno");
      if (relleno) {
        relleno.style.width = `${Math.max(0, Math.min(100, Math.round((numero - indice) * 100)))}%`;
      }
      estrella.querySelectorAll(".estrella-mitad").forEach((boton) => {
        boton.setAttribute("aria-checked", String(Number(boton.dataset.valor) === numero));
      });
    });
    const hidden = document.getElementById("resenaCalificacionValor");
    if (hidden) hidden.value = String(numero);
    const texto = document.getElementById("resenaCalificacionTexto");
    if (texto) texto.textContent = textoCalificacion(numero);
  }

  function configurarEstrellasInput() {
    const grupo = document.getElementById("resenaCalificacion");
    if (!grupo || grupo.dataset.configurado === "1") return;
    grupo.dataset.configurado = "1";
    grupo.addEventListener("click", (evento) => {
      const objetivo = evento.target;
      const boton = objetivo && typeof objetivo.closest === "function"
        ? objetivo.closest(".estrella-mitad")
        : null;
      if (!boton || !grupo.contains(boton)) return;
      pintarEstrellasInput(boton.dataset.valor);
    });
    grupo.addEventListener("keydown", (evento) => {
      if (!["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"].includes(evento.key)) return;
      evento.preventDefault();
      const actual = Number(grupo.dataset.valor) || 0;
      const paso = evento.key === "ArrowLeft" || evento.key === "ArrowDown" ? -0.5 : 0.5;
      pintarEstrellasInput(Math.max(0.5, Math.min(5, actual + paso)));
    });
    pintarEstrellasInput(grupo.dataset.valor || 0);
  }

  function iconoEmoji(tipo) {
    return tipo === "cafeteria" ? "☕" : "🍽️";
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

  function getUsername() {
    return window.UsuariosApp
      ? window.UsuariosApp.getUsername()
      : localStorage.getItem("username");
  }

  function haySesion() {
    return Boolean(getAccessToken() && getUsername());
  }

  function claveVistos() {
    return `rincones:lugaresVistos:v1:${getUsername()}`;
  }

  function irAIngresar() {
    if (window.UsuariosApp && window.UsuariosApp.irAIngresar) {
      window.UsuariosApp.irAIngresar();
      return;
    }
    window.location.assign("/ingresar/");
  }

  function estaConectado() {
    return Boolean(getAccessToken());
  }

  function mismoLugar(a, b) {
    if (!a || !b) return false;
    if (a.id && b.id && Number(a.id) === Number(b.id)) return true;
    if (a.place_id && b.place_id && a.place_id === b.place_id) return true;
    return false;
  }

  function claveDeLugar(lugar) {
    if (!lugar) return "";
    if (lugar.place_id) return `geo:${lugar.place_id}`;
    if (lugar.id) return `id:${lugar.id}`;
    return `coord:${lugar.latitud},${lugar.longitud}`;
  }

  function cargarLugaresVistos() {
    if (vistosCargados) return;
    vistosCargados = true;
    lugaresVistos = [];
    if (!haySesion()) return;
    try {
      const clave = claveVistos();
      let crudo = localStorage.getItem(clave);
      if (!crudo) {
        const legado = localStorage.getItem(CLAVE_VISTOS_LEGADO);
        if (legado) {
          crudo = legado;
          localStorage.setItem(clave, legado);
          localStorage.removeItem(CLAVE_VISTOS_LEGADO);
        }
      }
      if (!crudo) return;
      const datos = JSON.parse(crudo);
      if (!Array.isArray(datos)) return;
      const unicos = new Map();
      for (const lugar of datos) {
        if (!lugar || typeof lugar !== "object" || !lugar.nombre) continue;
        const claveLugar = claveDeLugar(lugar);
        if (unicos.has(claveLugar)) continue;
        unicos.set(claveLugar, lugar);
      }
      lugaresVistos = [...unicos.values()];
    } catch {
      lugaresVistos = [];
    }
  }

  function guardarLugaresVistos() {
    if (!haySesion()) return;
    try {
      localStorage.setItem(claveVistos(), JSON.stringify(lugaresVistos));
    } catch {
      return;
    }
  }

  async function cargarLugaresAdmin() {
    if (!getIsStaff()) {
      lugaresAdmin = [];
      adminListaCargada = true;
      return;
    }
    const headers = {};
    if (getAccessToken()) headers.Authorization = `Bearer ${getAccessToken()}`;
    try {
      const res = await fetch(`${API_BASE}/lugares/`, { headers });
      if (!res.ok) {
        lugaresAdmin = [];
        return;
      }
      const data = await res.json();
      const lista = Array.isArray(data)
        ? data
        : (Array.isArray(data.results) ? data.results : []);
      lugaresAdmin = lista.filter((lugar) => Number(lugar.cantidad_resenas) > 0);
    } catch {
      lugaresAdmin = [];
    } finally {
      adminListaCargada = true;
    }
  }

  function registrarLugarVisto(lugar) {
    if (!haySesion()) return;
    if (!lugar || !lugar.nombre) return;
    cargarLugaresVistos();
    const clave = claveDeLugar(lugar);
    const indice = lugaresVistos.findIndex((visto) => (
      claveDeLugar(visto) === clave || mismoLugar(visto, lugar)
    ));
    const previo = indice >= 0 ? lugaresVistos[indice] : null;
    if (indice >= 0) lugaresVistos.splice(indice, 1);
    lugaresVistos.unshift({ ...previo, ...lugar });
    guardarLugaresVistos();
  }

  function sincronizarLugaresVistos() {
    if (lugaresVistos.length === 0) return;
    const combinados = lugaresCombinados();
    let cambio = false;
    lugaresVistos = lugaresVistos.map((visto) => {
      const actual = combinados.find((lugar) => (
        mismoLugar(lugar, visto) || claveDeLugar(lugar) === claveDeLugar(visto)
      ));
      if (!actual) return visto;
      const fusionado = {
        ...visto,
        ...actual,
        id: actual.id || visto.id,
        place_id: actual.place_id || visto.place_id,
      };
      if (JSON.stringify(fusionado) !== JSON.stringify(visto)) cambio = true;
      return fusionado;
    });
    if (cambio) guardarLugaresVistos();
  }

  function buscarLugarPorItem(id, placeId) {
    const listas = [lugaresVistos, lugaresCombinados()];
    for (const lista of listas) {
      const encontrado = lista.find((actual) => (
        id ? Number(actual.id) === id : Boolean(placeId && actual.place_id === placeId)
      ));
      if (encontrado) return encontrado;
    }
    return null;
  }

  function renderListaVistos() {
    const buscador = document.getElementById("searchInput");
    const filtro = normalizarZona(buscador ? buscador.value : "");
    if (getIsStaff()) {
      const conResenas = filtro
        ? lugaresAdmin.filter((lugar) => normalizarZona(
          `${lugar.nombre || ""} ${lugar.direccion || ""}`
        ).includes(filtro))
        : lugaresAdmin;
      const mensajeVacio = !adminListaCargada
        ? "Cargando lugares con reseñas..."
        : (lugaresAdmin.length === 0
          ? "No hay lugares con reseñas todavía."
          : "Ningún lugar con reseñas coincide con la búsqueda.");
      renderLugares(conResenas, mensajeVacio);
      return;
    }
    cargarLugaresVistos();
    if (!haySesion()) {
      renderLugares([], "Inicia sesión para guardar los lugares que veas.");
      return;
    }
    const vistos = filtro
      ? lugaresVistos.filter((lugar) => normalizarZona(
        `${lugar.nombre || ""} ${lugar.direccion || ""}`
      ).includes(filtro))
      : lugaresVistos;
    const mensajeVacio = lugaresVistos.length === 0
      ? "Aún no has visto ningún lugar. Haz clic en un pin del mapa para ver su descripción."
      : "Ningún lugar visto coincide con la búsqueda.";
    renderLugares(vistos, mensajeVacio);
  }

  function pintarBotonEstado(boton, activo, tipo) {
    if (!boton) return;
    boton.classList.toggle("activo", activo);
    boton.setAttribute("aria-pressed", String(activo));
    if (tipo === "favorito") {
      boton.textContent = activo ? "★ Favorito" : "☆ Favorito";
    } else {
      boton.textContent = activo ? "✓ Visitado" : "Marcar visitado";
    }
  }

  function actualizarLugarEnMemoria(lugar, cambios) {
    cargarLugaresVistos();
    for (const lista of [lugaresLocales, lugaresGeo]) {
      const encontrado = lista.find((item) => mismoLugar(item, lugar));
      if (encontrado) Object.assign(encontrado, cambios);
    }
    const visto = lugaresVistos.find((item) => (
      mismoLugar(item, lugar) || claveDeLugar(item) === claveDeLugar(lugar)
    ));
    if (visto) {
      Object.assign(visto, cambios);
      guardarLugaresVistos();
    }
    if (lugarSeleccionado && mismoLugar(lugarSeleccionado, lugar)) {
      Object.assign(lugarSeleccionado, cambios);
    }
  }

  function actualizarBotonesEstado(lugar) {
    if (!lugar) return;

    if (lugarSeleccionado && mismoLugar(lugarSeleccionado, lugar)) {
      pintarBotonEstado(document.getElementById("detalleFavoritoBtn"), Boolean(lugar.es_favorito), "favorito");
      pintarBotonEstado(document.getElementById("detalleVisitadoBtn"), Boolean(lugar.es_visitado), "visitado");
    }

    const lista = document.getElementById("lugaresList");
    if (!lista) return;
    lista.querySelectorAll(".lugar-item-seleccionable").forEach((item) => {
      const id = Number(item.dataset.id) || null;
      const placeId = item.dataset.placeId || null;
      const coincide = lugar.id
        ? id === Number(lugar.id)
        : Boolean(placeId && lugar.place_id && placeId === lugar.place_id);
      if (!coincide) return;
      pintarBotonEstado(item.querySelector("[data-favorito]"), Boolean(lugar.es_favorito), "favorito");
      pintarBotonEstado(item.querySelector("[data-visitado]"), Boolean(lugar.es_visitado), "visitado");
    });
  }

  async function alternarEstadoLugar(lugar, tipo) {
    if (!estaConectado()) {
      irAIngresar();
      return;
    }
    lugar = await guardarLugarGeoapify(lugar);
    if (!lugar || !lugar.id) {
      alert("No se pudo guardar el lugar para marcarlo. Intenta nuevamente.");
      return;
    }

    const ruta = tipo === "favorito" ? "favorito" : "visitado";
    try {
      const res = await fetch(`${API_BASE}/lugares/${lugar.id}/${ruta}/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${getAccessToken()}` },
      });
      if (res.status === 401) {
        if (window.UsuariosApp) window.UsuariosApp.clearSession();
        irAIngresar();
        return;
      }
      if (!res.ok) {
        alert("No se pudo actualizar el lugar. Intenta nuevamente.");
        return;
      }
      const data = await res.json();
      const cambios = tipo === "favorito"
        ? { es_favorito: Boolean(data.favorito) }
        : { es_visitado: Boolean(data.visitado) };
      actualizarLugarEnMemoria(lugar, cambios);
      const actual = lugarSeleccionado && mismoLugar(lugarSeleccionado, lugar)
        ? lugarSeleccionado
        : lugar;
      actualizarBotonesEstado({ ...actual, ...cambios });
      if (window.UsuariosApp && window.UsuariosApp.cargarPerfil) {
        window.UsuariosApp.cargarPerfil();
      }
    } catch {
      alert("Error de conexión con el servidor.");
    }
  }

  function toggleSidebar(open) {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("backdrop");
    if (sidebar) {
      sidebar.classList.toggle("open", open);
      sidebar.setAttribute("aria-hidden", String(!open));
    }
    if (backdrop) backdrop.classList.toggle("hidden", !open);
  }

  function normalizarZona(valor) {
    return (valor || "").trim().toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function centroActivo() {
    const seleccion = seleccionesZonas.comuna || seleccionesZonas.region;
    if (seleccion && seleccion.latitud && seleccion.longitud) {
      return { latitud: Number(seleccion.latitud), longitud: Number(seleccion.longitud) };
    }
    return CENTRO_INICIAL;
  }

  function centroMapaActual() {
    if (mapInstance) {
      const centro = mapInstance.getCenter();
      return { latitud: centro.lat, longitud: centro.lng };
    }
    return centroActivo();
  }

  function limitesVisibles() {
    if (!mapInstance) return null;
    const limites = mapInstance.getBounds();
    if (!limites || !limites.isValid()) return null;
    return {
      north: Number(limites.getNorth().toFixed(6)),
      south: Number(limites.getSouth().toFixed(6)),
      east: Number(limites.getEast().toFixed(6)),
      west: Number(limites.getWest().toFixed(6)),
    };
  }

  function distanciaM(latitud1, longitud1, latitud2, longitud2) {
    const radio = 6371000;
    const a = (latitud2 - latitud1) * Math.PI / 180;
    const o = (longitud2 - longitud1) * Math.PI / 180;
    const lat1 = latitud1 * Math.PI / 180;
    const lat2 = latitud2 * Math.PI / 180;
    const h = Math.sin(a / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(o / 2) ** 2;
    return 2 * radio * Math.asin(Math.sqrt(h));
  }

  function setMapHint(texto) {
    const hint = document.getElementById("mapHint");
    if (hint) hint.textContent = texto;
  }

  function moverMapaSinEvento(fn) {
    ignorarMovimientoMapa = true;
    const mapa = mapInstance;
    let restaurado = false;
    const restaurar = () => {
      if (restaurado) return;
      restaurado = true;
      ignorarMovimientoMapa = false;
      if (mapa) mapa.off("moveend", restaurar);
    };
    if (mapa) mapa.once("moveend", restaurar);
    fn();
    setTimeout(restaurar, 1000);
  }

  function initLeafletMap() {
    if (!window.L || document.getElementById("map") === null || mapInstance) return;
    mapInstance = L.map("map").setView([CENTRO_INICIAL.latitud, CENTRO_INICIAL.longitud], 12);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
      referrerPolicy: "strict-origin-when-cross-origin",
    }).addTo(mapInstance);

    mapInstance.on("moveend zoomend dragend", () => {
      if (ignorarMovimientoMapa) return;
      clearTimeout(temporizadorMapaDetenido);
      temporizadorMapaDetenido = setTimeout(actualizarPorMapa, 300);
    });
  }

  async function actualizarPorMapa() {
    setMapHint("Actualizando lugares del área visible...");
    await Promise.all([cargarLugares(), buscarEnMapa({ mover: false })]);
    renderizarMarcadores();
    setMapHint(
      `Mostrando ${lugaresCombinados().length} lugares en el área visible del mapa.`
    );
  }

  async function cargarLugares() {
    const valor = (id) => {
      const elemento = document.getElementById(id);
      return elemento ? elemento.value : "";
    };
    const region = valor("regionFilter");
    const comuna = valor("comunaFilter");
    const categoria = valor("categoriaMapSelect");
    const centro = centroMapaActual();
    const limites = limitesVisibles();
    const params = new URLSearchParams();
    if (region) params.append("region", region);
    if (comuna) params.append("comuna", comuna);
    params.append("lat", String(centro.latitud));
    params.append("lon", String(centro.longitud));
    if (limites) {
      Object.entries(limites).forEach(([clave, valorBounds]) => params.append(clave, String(valorBounds)));
    }
    if (categoria === "catering.restaurant") params.append("tipo", "restaurante");
    if (categoria === "catering.cafe") params.append("tipo", "cafeteria");

    const token = ++tokenLista;
    const headers = {};
    if (getAccessToken()) headers.Authorization = `Bearer ${getAccessToken()}`;
    if (controladorLista) controladorLista.abort();
    controladorLista = new AbortController();

    try {
      const res = await fetch(`${API_BASE}/lugares/?${params.toString()}`, {
        headers,
        signal: controladorLista.signal,
      });
      if (token !== tokenLista) return;
      if (res.status === 401) {
        if (window.UsuariosApp) window.UsuariosApp.clearSession();
        renderListaVistos();
        return;
      }
      if (!res.ok) {
        lugaresLocales = [];
        sincronizarLugaresVistos();
        renderListaVistos();
        return;
      }
      lugaresLocales = await res.json();
      if (token !== tokenLista) return;
      sincronizarLugaresVistos();
      renderListaVistos();
    } catch (error) {
      if (error.name === "AbortError" || token !== tokenLista) return;
      lugaresLocales = [];
      sincronizarLugaresVistos();
      renderListaVistos();
    }
  }

  function lugaresCombinados() {
    const combinados = new Map();
    for (const lugar of [...lugaresLocales, ...lugaresGeo]) {
      const clave = lugar.place_id || lugar.id || `${lugar.latitud},${lugar.longitud}`;
      const previo = combinados.get(clave);
      if (previo) {
        combinados.set(clave, {
          ...previo,
          ...lugar,
          id: lugar.id || previo.id,
          place_id: lugar.place_id || previo.place_id,
          permisos_usuario: lugar.permisos_usuario || previo.permisos_usuario,
        });
      } else {
        combinados.set(clave, lugar);
      }
    }
    return [...combinados.values()];
  }

  function aplicarScrollLista() {
    const listEl = document.getElementById("lugaresList");
    const seccion = document.getElementById("lista-section");
    if (!listEl) return;
    listEl.style.maxHeight = "";
    listEl.classList.remove("con-scroll");
    if (seccion) {
      seccion.style.removeProperty("--altura-lista-tres-filas");
      seccion.style.removeProperty("--altura-paneles-lista");
    }
    const items = Array.from(listEl.children).filter((hijo) => !hijo.classList.contains("empty-state"));
    if (items.length === 0) return;

    const estilo = window.getComputedStyle(listEl);
    const gap = parseFloat(estilo.rowGap) || 0;
    const tops = [...new Set(items.map((item) => item.offsetTop))].sort((a, b) => a - b);
    let alturaTresFilas;
    if (tops.length > 3) {
      alturaTresFilas = tops[3] - tops[0] - gap;
    } else {
      const inicio = tops[0];
      const fin = Math.max(...items.map((item) => item.offsetTop + item.offsetHeight));
      const altoPromedio = ((fin - inicio) - gap * (tops.length - 1)) / tops.length;
      alturaTresFilas = altoPromedio * 3 + gap * 2;
    }
    listEl.style.maxHeight = `${alturaTresFilas}px`;
    if (tops.length > 3) listEl.classList.add("con-scroll");

    if (!seccion) return;
    seccion.style.setProperty("--altura-lista-tres-filas", `${alturaTresFilas}px`);
    const panel = seccion.querySelector(".list-panel");
    if (!panel) return;
    const cabecera = panel.querySelector(".panel-header");
    const estiloPanel = window.getComputedStyle(panel);
    const relleno = (parseFloat(estiloPanel.paddingTop) || 0)
      + (parseFloat(estiloPanel.paddingBottom) || 0)
      + (parseFloat(estiloPanel.borderTopWidth) || 0)
      + (parseFloat(estiloPanel.borderBottomWidth) || 0);
    const margen = cabecera ? (parseFloat(window.getComputedStyle(cabecera).marginBottom) || 0) : 0;
    const alturaPaneles = alturaTresFilas + (cabecera ? cabecera.offsetHeight : 0) + margen + relleno;
    seccion.style.setProperty("--altura-paneles-lista", `${alturaPaneles}px`);
  }

  function configurarNombresLargos() {
    const listEl = document.getElementById("lugaresList");
    if (!listEl) return;
    const reducirMovimiento = window.matchMedia
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    listEl.querySelectorAll(".lugar-nombre").forEach((contenedor) => {
      const track = contenedor.querySelector(".lugar-nombre-track");
      const primerTexto = contenedor.querySelector(".lugar-nombre-texto");
      if (!track || !primerTexto) return;

      contenedor.classList.remove("es-largo");
      track.style.removeProperty("--marquee-shift");
      track.style.removeProperty("--marquee-duration");
      if (reducirMovimiento) return;

      const disponible = contenedor.clientWidth;
      if (!disponible) return;
      const anchoTexto = primerTexto.offsetWidth || primerTexto.scrollWidth;
      if (anchoTexto <= disponible + 1) return;

      const gap = parseFloat(window.getComputedStyle(track).columnGap) || 24;
      const desplazamiento = anchoTexto + gap;
      const duracion = Math.max(6, desplazamiento / 45);
      track.style.setProperty("--marquee-shift", `${desplazamiento}px`);
      track.style.setProperty("--marquee-duration", `${duracion}s`);
      contenedor.classList.add("es-largo");
    });
  }

  function renderLugares(lugares, mensajeVacio = "Aún no has visto ningún lugar. Haz clic en un pin del mapa para ver su descripción.") {
    const listEl = document.getElementById("lugaresList");
    if (!listEl) return;

    const lista = Array.isArray(lugares) ? lugares : [];
    const firma = JSON.stringify([
      mensajeVacio,
      lista.map((lugar) => ({
        id: lugar.place_id || lugar.id || `${lugar.latitud},${lugar.longitud}`,
        nombre: lugar.nombre || "",
        direccion: lugar.direccion || "",
        calificacion: lugar.calificacion ?? lugar.promedio_resenas ?? null,
        cantidad: lugar.cantidad_resenas ?? null,
        favorito: Boolean(lugar.es_favorito),
        visitado: Boolean(lugar.es_visitado),
      })),
    ]);
    if (firma === firmaLista) return;
    firmaLista = firma;

    const html = lista.length === 0
      ? `<li class="empty-state">${escapeHtml(mensajeVacio)}</li>`
      : lista.map((lugar) => {
        const puedeBorrar = lugar.id && Array.isArray(lugar.permisos_usuario)
          && lugar.permisos_usuario.includes("delete_lugarcomida");
        const calificacion = lugar.calificacion ?? lugar.promedio_resenas;
        const cantidad = Number(lugar.cantidad_resenas) || 0;
        const nombre = lugar.nombre || "Lugar sin nombre";
        const textoResena = calificacion
          ? `${textoCalificacion(calificacion)}${cantidad ? ` · ${cantidad} reseña${cantidad === 1 ? "" : "s"}` : ""}`
          : "Sin reseñas";
        const favoritoActivo = Boolean(lugar.es_favorito);
        const visitadoActivo = Boolean(lugar.es_visitado);
        const mostrarAcciones = estaConectado();
        return `
          <li class="lugar-item lugar-item-seleccionable"
              data-id="${lugar.id || ""}"
              data-place-id="${escapeHtml(lugar.place_id || "")}"
              role="button"
              tabindex="0"
              aria-label="Ver ${escapeHtml(nombre)} en el mapa">
            <div class="lugar-nombre" title="${escapeHtml(nombre)}">
              <div class="lugar-nombre-track">
                <span class="lugar-nombre-texto">${escapeHtml(nombre)}</span>
                <span class="lugar-nombre-texto" aria-hidden="true">${escapeHtml(nombre)}</span>
              </div>
            </div>
            <div class="lugar-resena">
              <div class="lugar-resena-estrellas">${estrellas(calificacion)}</div>
              <p class="lugar-resena-texto">${escapeHtml(textoResena)}</p>
            </div>
            <div class="lugar-acciones ${mostrarAcciones ? "" : "hidden"}">
              <button type="button" class="btn btn-outline btn-estado ${favoritoActivo ? "activo" : ""}" data-favorito="${lugar.id || ""}" aria-pressed="${favoritoActivo}">${favoritoActivo ? "★ Favorito" : "☆ Favorito"}</button>
              <button type="button" class="btn btn-outline btn-estado ${visitadoActivo ? "activo" : ""}" data-visitado="${lugar.id || ""}" aria-pressed="${visitadoActivo}">${visitadoActivo ? "✓ Visitado" : "Marcar visitado"}</button>
              ${
                puedeBorrar
                  ? `<button class="btn btn-danger" data-eliminar="${lugar.id}">Eliminar</button>`
                  : ""
              }
            </div>
          </li>
        `;
      }).join("");

    const tokenRender = ++tokenRenderLista;
    const reducirMovimiento = window.matchMedia
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const aplicar = () => {
      if (tokenRender !== tokenRenderLista) return;
      listEl.innerHTML = html;
      listEl.classList.remove("saliendo");
      if (window.requestAnimationFrame) {
        window.requestAnimationFrame(() => {
          aplicarScrollLista();
          configurarNombresLargos();
        });
      } else {
        aplicarScrollLista();
        configurarNombresLargos();
      }
    };

    if (listEl.children.length > 0 && !reducirMovimiento) {
      listEl.classList.add("saliendo");
      setTimeout(aplicar, 120);
    } else {
      aplicar();
    }
  }

  async function eliminarLugar(id) {
    try {
      const res = await fetch(`${API_BASE}/lugares/${id}/`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${getAccessToken() || ""}` },
      });
      if (!res.ok) {
        alert("No tienes permisos sobre este lugar para eliminarlo.");
        return;
      }
      await cargarLugares();
      await buscarEnMapa({ mover: false });
      renderizarMarcadores();
    } catch {
      alert("No se pudo eliminar el lugar.");
    }
  }

  function iconoParaMarker(tipo) {
    return L.divIcon({
      className: `marker-icon ${tipo === "cafeteria" ? "cafeteria" : ""}`,
      html: iconoEmoji(tipo),
      iconSize: [38, 38],
      iconAnchor: [19, 38],
      popupAnchor: [0, -34],
    });
  }

  function renderizarMarcadores(modoVista = null) {
    if (!window.L) return;
    initLeafletMap();
    if (!mapInstance) return;

    markers.forEach((marker) => mapInstance.removeLayer(marker));
    markers = [];
    if (markerSeleccion && mapInstance.hasLayer(markerSeleccion)) {
      mapInstance.removeLayer(markerSeleccion);
    }
    markerSeleccion = null;

    const centro = centroMapaActual();
    const grupo = [];
    const todos = lugaresCombinados().sort((a, b) => {
      const distanciaA = Number.isFinite(Number(a.latitud)) && Number.isFinite(Number(a.longitud))
        ? distanciaM(centro.latitud, centro.longitud, Number(a.latitud), Number(a.longitud))
        : Infinity;
      const distanciaB = Number.isFinite(Number(b.latitud)) && Number.isFinite(Number(b.longitud))
        ? distanciaM(centro.latitud, centro.longitud, Number(b.latitud), Number(b.longitud))
        : Infinity;
      return distanciaA - distanciaB;
    });

    todos.forEach((lugar) => {
      if (lugar.latitud === null || lugar.latitud === undefined || lugar.latitud === "") return;
      if (lugar.longitud === null || lugar.longitud === undefined || lugar.longitud === "") return;
      const tipo = lugar.tipo || (String(lugar.categoria || "").includes("cafe") ? "cafeteria" : "restaurante");
      const latlng = [Number(lugar.latitud), Number(lugar.longitud)];
      const marker = L.marker(latlng, { icon: iconoParaMarker(tipo) })
        .bindPopup(`<strong>${iconoEmoji(tipo)} ${escapeHtml(lugar.nombre)}</strong><br>${escapeHtml(lugar.direccion)}`);
      marker.on("click", () => seleccionarLugar(lugar));
      marker.addTo(mapInstance);
      markers.push(marker);
      grupo.push(latlng);
    });

    if (modoVista === "centro") {
      moverMapaSinEvento(() => mapInstance.setView([centro.latitud, centro.longitud], 12));
    } else if (modoVista === "bounds" && grupo.length > 0) {
      moverMapaSinEvento(() => mapInstance.fitBounds(grupo, { padding: [30, 30] }));
    }
  }

  async function buscarEnMapa(opciones = {}) {
    initLeafletMap();
    const mover = opciones.mover !== false;
    const token = ++tokenMapa;
    setMapHint("Buscando lugares en el área visible del mapa...");

    const valor = (id) => {
      const elemento = document.getElementById(id);
      return elemento ? elemento.value : "";
    };
    const centro = centroMapaActual();
    const params = new URLSearchParams({
      q: valor("mapSearchInput").trim(),
      categoria: valor("categoriaMapSelect") || "todos",
      comuna: valor("comunaFilter").trim(),
      region: valor("regionFilter").trim(),
      comuna_place_id: valor("comunaPlaceId"),
      region_place_id: valor("regionPlaceId"),
      centro_lat: String(centro.latitud),
      centro_lon: String(centro.longitud),
    });
    const limites = limitesVisibles();
    if (limites) {
      Object.entries(limites).forEach(([clave, valorBounds]) => params.append(clave, String(valorBounds)));
    }
    const conZona = Boolean(
      params.get("comuna") || params.get("region")
      || params.get("comuna_place_id") || params.get("region_place_id")
    );

    if (controladorMapa) controladorMapa.abort();
    controladorMapa = new AbortController();

    try {
      const res = await fetch(`${API_BASE}/maps/buscar/?${params.toString()}`, {
        signal: controladorMapa.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (token !== tokenMapa) return;
      if (!res.ok || data.error) {
        setMapHint(data.error || "No se pudo buscar lugares.");
        return;
      }

      lugaresGeo = Array.isArray(data.resultados) ? data.resultados : [];
      sincronizarLugaresVistos();
      renderListaVistos();
      renderizarMarcadores(mover && conZona ? "bounds" : null);
      if (mover && conZona && data.centro && lugaresGeo.length === 0 && mapInstance) {
        moverMapaSinEvento(() => {
          mapInstance.setView([data.centro.latitud, data.centro.longitud], 10);
        });
      }

      const total = Number(data.total_mostrados) || lugaresGeo.length;
      const zona = [params.get("region"), params.get("comuna")].filter(Boolean).join(" / ");
      const area = zona ? zona : "el área visible del mapa";
      setMapHint(lugaresGeo.length === 0
        ? `No se encontraron lugares en ${area}. Prueba con otra zona.`
        : data.truncado
          ? `Mostrando ${total} lugares más cercanos en ${area}; afina la zona.`
          : `Mostrando ${total} lugares en ${area}. Haz clic en un pin o en un lugar de la lista para ver reseñas.`);
    } catch (error) {
      if (error.name === "AbortError" || token !== tokenMapa) return;
      setMapHint("No se pudo cargar el mapa. Intenta nuevamente.");
    }
  }

  function configurarAutocomplete(inputId, datalistId, hiddenId, tipo, clave) {
    const input = document.getElementById(inputId);
    const datalist = document.getElementById(datalistId);
    const hidden = document.getElementById(hiddenId);
    if (!input || !datalist || !hidden) return;
    const etiquetaCampo = tipo === "state" ? "la región" : "la comuna";
    let temporizador = null;
    let seleccion = null;

    function etiquetaVisible(sugerencia) {
      if (clave === "comuna") return sugerencia.comuna || sugerencia.nombre || sugerencia.formatted;
      return sugerencia.region || sugerencia.nombre || sugerencia.formatted;
    }

    function aplicarSugerencia(sugerencia, actualizarTexto = false) {
      if (sugerencia) {
        seleccion = { ...sugerencia, etiqueta: etiquetaVisible(sugerencia) };
        seleccionesZonas[clave] = sugerencia;
        hidden.value = sugerencia.place_id;
        if (actualizarTexto) input.value = seleccion.etiqueta;
      } else {
        seleccion = null;
        seleccionesZonas[clave] = null;
        hidden.value = "";
      }
    }

    input.addEventListener("input", () => {
      clearTimeout(temporizador);
      const texto = input.value.trim();
      if (!seleccion || normalizarZona(texto) !== normalizarZona(seleccion.etiqueta)) {
        aplicarSugerencia(null);
      }
      if (texto.length < 2) {
        datalist.innerHTML = "";
        return;
      }
      temporizador = setTimeout(async () => {
        try {
          const params = new URLSearchParams({ text: texto, tipo });
          const res = await fetch(`${API_BASE}/maps/autocomplete/?${params.toString()}`);
          if (!res.ok) return;
          const data = await res.json();
          if (!Array.isArray(data.sugerencias)) return;
          if (input.value.trim() !== texto) return;
          sugerenciasZonas[clave] = {};
          datalist.innerHTML = data.sugerencias.map((sugerencia) => {
            const etiqueta = sugerencia.formatted || sugerencia.nombre;
            sugerenciasZonas[clave][normalizarZona(etiqueta)] = sugerencia;
            return `<option value="${escapeHtml(etiqueta)}"></option>`;
          }).join("");
          if (data.sugerencias.length === 0 && !hidden.value) {
            setMapHint(`No encontramos ${etiquetaCampo} con "${texto}". Prueba con otra ortografía.`);
          }
        } catch {
          return;
        }
      }, 250);
    });

    input.addEventListener("change", async () => {
      sugerenciasZonas[clave] = sugerenciasZonas[clave] || {};
      const texto = input.value.trim();
      const sugerencia = sugerenciasZonas[clave][normalizarZona(texto)];
      if (sugerencia) {
        aplicarSugerencia(sugerencia, true);
      } else {
        aplicarSugerencia(null);
        if (texto.length >= 2) setMapHint(`Selecciona una sugerencia válida para ${etiquetaCampo}.`);
      }
      await buscarEnMapa();
      await cargarLugares();
    });
  }

  async function guardarLugarGeoapify(lugar) {
    if (lugar.id) return lugar;
    if (lugar.place_id && idsPorPlaceId.has(lugar.place_id)) {
      return { ...lugar, id: idsPorPlaceId.get(lugar.place_id) };
    }
    if (!lugar.place_id) return lugar;
    try {
      const res = await fetch(`${API_BASE}/lugares/desde-geoapify/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          place_id: lugar.place_id,
          nombre: lugar.nombre,
          direccion: lugar.direccion,
          comuna: lugar.comuna,
          region: lugar.region,
          latitud: lugar.latitud,
          longitud: lugar.longitud,
          tipo: lugar.tipo,
        }),
      });
      if (!res.ok) return lugar;
      const guardado = await res.json();
      idsPorPlaceId.set(lugar.place_id, guardado.id);
      await cargarLugares();
      renderizarMarcadores();
      return { ...lugar, ...guardado, tipo: guardado.tipo || lugar.tipo };
    } catch {
      return lugar;
    }
  }

  async function seleccionarLugar(lugar) {
    if (markerSeleccion && mapInstance && mapInstance.hasLayer(markerSeleccion)) {
      mapInstance.removeLayer(markerSeleccion);
    }
    markerSeleccion = null;

    lugar = await guardarLugarGeoapify(lugar);
    lugarSeleccionado = lugar;
    registrarLugarVisto(lugar);
    renderListaVistos();
    const detalleVacio = document.getElementById("detalleVacio");
    const detalleContenido = document.getElementById("detalleContenido");
    if (detalleVacio) detalleVacio.classList.add("hidden");
    if (detalleContenido) detalleContenido.classList.remove("hidden");
    const detalleHint = document.getElementById("detalleHint");
    if (detalleHint) detalleHint.textContent = "Lugar seleccionado en el mapa.";
    renderDetalle(lugar);
    if (lugar.id) {
      cargarResenas(lugar.id);
    } else {
      renderResenas([]);
    }
    actualizarFormularioResena();
    return lugar;
  }

  async function irALugarDesdeLista(lugar) {
    tokenMapa += 1;
    initLeafletMap();
    const seleccionado = await seleccionarLugar(lugar);
    if (!seleccionado || seleccionado.latitud === null || seleccionado.latitud === undefined
      || seleccionado.longitud === null || seleccionado.longitud === undefined || !mapInstance) {
      setMapHint("Este lugar no tiene coordenadas para mostrar en el mapa.");
      return;
    }

    const latlng = [Number(seleccionado.latitud), Number(seleccionado.longitud)];
    moverMapaSinEvento(() => mapInstance.setView(latlng, 15, { animate: true }));
    const tipo = seleccionado.tipo
      || (String(seleccionado.categoria || "").includes("cafe") ? "cafeteria" : "restaurante");
    markerSeleccion = L.marker(latlng, { icon: iconoParaMarker(tipo) })
      .bindPopup(`<strong>${iconoEmoji(tipo)} ${escapeHtml(seleccionado.nombre)}</strong><br>${escapeHtml(seleccionado.direccion)}`);
    markerSeleccion.on("click", () => seleccionarLugar(seleccionado));
    markerSeleccion.addTo(mapInstance);
    markerSeleccion.openPopup();
    setMapHint("Lugar seleccionado desde la lista.");
    const detalleHint = document.getElementById("detalleHint");
    if (detalleHint) detalleHint.textContent = "Lugar seleccionado desde la lista.";

    const seccion = document.getElementById("mapa-section");
    if (seccion && typeof seccion.scrollIntoView === "function") {
      seccion.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderDetalle(lugar) {
    const texto = (id, valor) => {
      const elemento = document.getElementById(id);
      if (elemento) elemento.textContent = valor;
    };
    const ubicacion = [lugar.direccion, lugar.comuna, lugar.region].filter(Boolean).join(" · ");
    const tipo = lugar.tipo || (String(lugar.categoria || "").includes("cafe") ? "cafeteria" : "restaurante");
    const nombreTipo = tipo === "cafeteria" ? "Cafetería" : "Restaurante";
    const detalleCocina = lugar.tipo_cocina
      || String(lugar.categoria || "").replace(/^catering\./, "").replace(/\./g, " ");
    const promedio = lugar.promedio_resenas;
    const cantidad = Number(lugar.cantidad_resenas) || 0;

    texto("detalleNombre", lugar.nombre || "Lugar sin nombre");
    texto("detalleUbicacion", ubicacion || "Ubicación no disponible");
    texto("detalleCategoria", `${iconoEmoji(tipo)} ${nombreTipo}${detalleCocina && detalleCocina !== nombreTipo ? ` · ${detalleCocina}` : ""}`);
    const detalleEstrellas = document.getElementById("detalleEstrellas");
    if (detalleEstrellas) detalleEstrellas.innerHTML = estrellas(promedio);
    texto("detallePromedio", promedio ? `${Number(promedio).toFixed(1)} / 5` : "Sin reseñas");
    texto("detalleCantidad", cantidad ? `${cantidad} reseña${cantidad === 1 ? "" : "s"}` : "Sé el primero en opinar");

    const acciones = document.getElementById("detalleEstadoAcciones");
    if (acciones) acciones.classList.toggle("hidden", !estaConectado());
    pintarBotonEstado(document.getElementById("detalleFavoritoBtn"), Boolean(lugar.es_favorito), "favorito");
    pintarBotonEstado(document.getElementById("detalleVisitadoBtn"), Boolean(lugar.es_visitado), "visitado");
  }

  async function cargarResenas(id) {
    const list = document.getElementById("resenasList");
    if (!list) return;
    list.innerHTML = `<p class="lugar-meta">Cargando reseñas...</p>`;
    try {
      const res = await fetch(`${API_BASE}/lugares/${id}/resenas/`);
      const data = await res.json().catch(() => []);
      renderResenas(res.ok && Array.isArray(data) ? data : []);
    } catch {
      renderResenas([]);
    }
  }

  function renderResenas(resenas) {
    const list = document.getElementById("resenasList");
    if (!list) return;
    if (!lugarSeleccionado || !lugarSeleccionado.id) {
      list.innerHTML = `<p class="lugar-meta">Selecciona un lugar del mapa o de la lista para ver sus reseñas.</p>`;
      return;
    }
    if (resenas.length === 0) {
      list.innerHTML = `<p class="lugar-meta">Todavía no hay reseñas. ¡Sé el primero en opinar!</p>`;
      return;
    }
    const puedeModerar = getIsStaff();
    list.innerHTML = resenas.map((resena) => `
      <article class="resena-card">
        <div class="resena-cabecera">
          <strong>${escapeHtml(resena.autor_username || "Usuario")}</strong>
          <span class="resena-estrellas">${estrellas(resena.calificacion)}</span>
        </div>
        <p>${escapeHtml(resena.comentario)}</p>
        <p class="lugar-meta">${resena.creado_en ? escapeHtml(new Date(resena.creado_en).toLocaleDateString("es-CL")) : ""}</p>
        ${puedeModerar ? `
          <div class="resena-acciones">
            <button type="button" class="btn btn-danger" data-eliminar-resena="${resena.id}">Eliminar</button>
            <button type="button" class="btn btn-outline" data-banear-resena="${resena.id}" data-usuario-id="${resena.autor || ""}" data-username="${escapeHtml(resena.autor_username || "Usuario")}">Banear</button>
          </div>
        ` : ""}
      </article>
    `).join("");
  }

  function actualizarFormularioResena() {
    const form = document.getElementById("resenaForm");
    const hint = document.getElementById("resenaLoginHint");
    const vacio = document.getElementById("calificacionVacio");
    const contenido = document.getElementById("calificacionContenido");
    const nombre = document.getElementById("calificacionLugar");
    if (!form || !hint) return;
    const claveLugar = lugarSeleccionado
      ? `${lugarSeleccionado.id || ""}|${lugarSeleccionado.place_id || ""}`
      : "";
    if (claveLugar !== lugarResenado) {
      lugarResenado = claveLugar;
      pintarEstrellasInput(0);
      const comentario = document.getElementById("resenaComentario");
      if (comentario) comentario.value = "";
      const error = document.getElementById("resenaError");
      if (error) error.textContent = "";
    }
    const guardado = Boolean(lugarSeleccionado && lugarSeleccionado.id);
    const puedeResenar = guardado && Boolean(getAccessToken());
    if (vacio) vacio.classList.toggle("hidden", Boolean(lugarSeleccionado));
    if (contenido) contenido.classList.toggle("hidden", !lugarSeleccionado);
    if (nombre) nombre.textContent = lugarSeleccionado ? lugarSeleccionado.nombre : "";
    form.classList.toggle("hidden", !puedeResenar);
    hint.classList.toggle("hidden", puedeResenar);
    if (!lugarSeleccionado) {
      hint.textContent = "Selecciona un lugar en el mapa o en la lista para calificarlo.";
    } else if (!guardado) {
      hint.textContent = "Este lugar aún no está disponible para reseñas.";
    } else if (!getAccessToken()) {
      const destino = window.location.pathname + window.location.search + window.location.hash;
      hint.innerHTML = `<a href="/ingresar/?next=${encodeURIComponent(destino)}">Inicia sesión</a> para dejar tu reseña.`;
    }
  }

  function abrirLugarDesdeEventoLista(evento) {
    const objetivo = evento.target;
    if (!objetivo || typeof objetivo.closest !== "function") return;
    const idEliminar = objetivo.closest("[data-eliminar]");
    if (idEliminar) {
      evento.stopPropagation();
      eliminarLugar(Number(idEliminar.dataset.eliminar));
      return;
    }
    const botonFavorito = objetivo.closest("[data-favorito]");
    const botonVisitado = objetivo.closest("[data-visitado]");
    if (botonFavorito || botonVisitado) {
      evento.stopPropagation();
      const item = objetivo.closest(".lugar-item-seleccionable");
      if (!item) return;
      const id = Number(item.dataset.id) || null;
      const placeId = item.dataset.placeId || null;
      const lugar = buscarLugarPorItem(id, placeId);
      if (lugar) alternarEstadoLugar(lugar, botonFavorito ? "favorito" : "visitado");
      return;
    }
    if (objetivo.closest("button")) return;
    const item = objetivo.closest(".lugar-item-seleccionable");
    if (!item) return;
    const id = Number(item.dataset.id) || null;
    const placeId = item.dataset.placeId || null;
    const lugar = buscarLugarPorItem(id, placeId);
    if (lugar) irALugarDesdeLista(lugar);
  }

  function init() {
    document.addEventListener("click", (evento) => {
      const objetivo = evento.target;
      if (!objetivo || typeof objetivo.closest !== "function") return;
      if (objetivo.closest("#openSidebarBtn")) toggleSidebar(true);
      if (objetivo.closest("#closeSidebarBtn")) toggleSidebar(false);
      if (objetivo.closest("#backdrop")) toggleSidebar(false);
      if (objetivo.closest(".sidebar-link")) toggleSidebar(false);
      if (objetivo.closest("#detalleFavoritoBtn")) {
        if (lugarSeleccionado) alternarEstadoLugar(lugarSeleccionado, "favorito");
        return;
      }
      if (objetivo.closest("#detalleVisitadoBtn")) {
        if (lugarSeleccionado) alternarEstadoLugar(lugarSeleccionado, "visitado");
        return;
      }
      if (objetivo.closest("#openAddLugarBtn")) {
        toggleSidebar(false);
        if (!getAccessToken()) {
          irAIngresar();
          return;
        }
        const modal = document.getElementById("lugarModal");
        const error = document.getElementById("lugarError");
        const form = document.getElementById("lugarForm");
        if (!modal || !form) return;
        if (error) error.textContent = "";
        form.reset();
        document.getElementById("lugarRegion").value = "Región Metropolitana";
        document.getElementById("lugarCalificacion").value = "4.5";
        modal.classList.remove("hidden");
      }
      if (objetivo.closest("#closeLugarModalBtn")) {
        const modal = document.getElementById("lugarModal");
        if (modal) modal.classList.add("hidden");
      }
    });

    const listEl = document.getElementById("lugaresList");
    if (listEl) {
      listEl.addEventListener("click", abrirLugarDesdeEventoLista);
      listEl.addEventListener("keydown", (evento) => {
        if (evento.key !== "Enter" && evento.key !== " ") return;
        evento.preventDefault();
        abrirLugarDesdeEventoLista(evento);
      });
    }

    const searchInput = document.getElementById("searchInput");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        clearTimeout(temporizadorBusquedaLocal);
        temporizadorBusquedaLocal = setTimeout(renderListaVistos, 150);
      });
    }

    const mapSearchBtn = document.getElementById("mapSearchBtn");
    if (mapSearchBtn) mapSearchBtn.addEventListener("click", () => buscarEnMapa());

    const categoriaMapSelect = document.getElementById("categoriaMapSelect");
    if (categoriaMapSelect) {
      categoriaMapSelect.addEventListener("change", async () => {
        await buscarEnMapa();
        await cargarLugares();
      });
    }

    const lugarForm = document.getElementById("lugarForm");
    if (lugarForm) {
      lugarForm.addEventListener("submit", async (evento) => {
        evento.preventDefault();
        const error = document.getElementById("lugarError");
        if (error) error.textContent = "";
        const valor = (id) => {
          const elemento = document.getElementById(id);
          return elemento ? elemento.value : "";
        };
        const payload = {
          nombre: valor("lugarNombre").trim(),
          direccion: valor("lugarDireccion").trim(),
          comuna: valor("lugarComuna").trim(),
          region: valor("lugarRegion").trim(),
          tipo_cocina: valor("lugarCocina").trim() || "Chilena",
          calificacion: parseFloat(valor("lugarCalificacion")) || 4.5,
        };
        if (mapInstance) {
          const center = mapInstance.getCenter();
          payload.latitud = Number(center.lat.toFixed(6));
          payload.longitud = Number(center.lng.toFixed(6));
        }
        try {
          const res = await fetch(`${API_BASE}/lugares/`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${getAccessToken() || ""}`,
            },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            if (error) error.textContent = textoErrorDesdeDatos(await res.json().catch(() => null));
            return;
          }
          const modal = document.getElementById("lugarModal");
          if (modal) modal.classList.add("hidden");
          await cargarLugares();
          await buscarEnMapa({ mover: false });
          renderizarMarcadores();
        } catch {
          if (error) error.textContent = "Error de conexión con el servidor.";
        }
      });
    }

    const resenaForm = document.getElementById("resenaForm");
    if (resenaForm) {
      resenaForm.addEventListener("submit", async (evento) => {
        evento.preventDefault();
        if (!lugarSeleccionado || !lugarSeleccionado.id) return;
        const errorEl = document.getElementById("resenaError");
        if (errorEl) errorEl.textContent = "";
        const valor = (id) => {
          const elemento = document.getElementById(id);
          return elemento ? elemento.value : "";
        };
        const calificacion = Number(valor("resenaCalificacionValor"));
        if (!calificacion || calificacion < 0.5 || calificacion > 5) {
          if (errorEl) errorEl.textContent = "Selecciona una calificación de 0,5 a 5 estrellas.";
          return;
        }
        const payload = {
          lugar: lugarSeleccionado.id,
          calificacion,
          comentario: valor("resenaComentario").trim(),
        };
        try {
          const res = await fetch(`${API_BASE}/lugares/${lugarSeleccionado.id}/resenas/`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${getAccessToken() || ""}`,
            },
            body: JSON.stringify(payload),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            if (errorEl) errorEl.textContent = textoErrorDesdeDatos(data);
            return;
          }
          const comentario = document.getElementById("resenaComentario");
          if (comentario) comentario.value = "";
          pintarEstrellasInput(0);
          await cargarResenas(lugarSeleccionado.id);
          const detalleRes = await fetch(`${API_BASE}/lugares/${lugarSeleccionado.id}/`);
          if (detalleRes.ok) {
            const actualizado = await detalleRes.json();
            lugarSeleccionado = { ...lugarSeleccionado, ...actualizado };
            renderDetalle(lugarSeleccionado);
          }
          await cargarLugares();
        } catch {
          if (errorEl) errorEl.textContent = "Error de conexión con el servidor.";
        }
      });
    }

    window.addEventListener("resize", () => {
      aplicarScrollLista();
      configurarNombresLargos();
    });
    window.addEventListener("usuarios:changed", () => {
      vistosCargados = false;
      lugaresVistos = [];
      adminListaCargada = false;
      lugaresAdmin = [];
      cargarLugaresVistos();
      renderListaVistos();
      if (getIsStaff()) cargarLugaresAdmin().then(renderListaVistos);
      actualizarFormularioResena();
      if (lugarSeleccionado) renderDetalle(lugarSeleccionado);
      cargarLugares();
    });

    initLeafletMap();
    configurarAutocomplete("regionFilter", "regionSugerencias", "regionPlaceId", "state", "region");
    configurarAutocomplete("comunaFilter", "comunaSugerencias", "comunaPlaceId", "city", "comuna");
    configurarEstrellasInput();
    actualizarFormularioResena();
    cargarLugaresVistos();
    renderListaVistos();
    if (getIsStaff()) cargarLugaresAdmin().then(renderListaVistos);
    cargarLugares();
    buscarEnMapa();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(configurarNombresLargos);
    }
  }

  function recargarResenasActuales() {
    if (lugarSeleccionado && lugarSeleccionado.id) cargarResenas(lugarSeleccionado.id);
    if (getIsStaff()) cargarLugaresAdmin().then(renderListaVistos);
  }

  window.LugaresApp = {
    recargar: actualizarPorMapa,
    buscar: buscarEnMapa,
    seleccionar: seleccionarLugar,
    recargarResenas: recargarResenasActuales,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
