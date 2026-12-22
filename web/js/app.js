// Control de Gastos · frontend
// Habla con la API de Java y dibuja los gráficos con SVG puro, sin librerías.

"use strict";

const $ = (sel) => document.querySelector(sel);
const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// valor por defecto; el real llega del servidor (tabla ajustes)
const PRESUPUESTO_INICIAL = 500;

const estado = {
  mes: mesActual(),   // "AAAA-MM"
  categoria: "",      // "" = todas las categorías (filtro de la lista)
  busqueda: "",       // búsqueda rápida por concepto
  editando: null,     // id del gasto en edición, o null
  presupuesto: PRESUPUESTO_INICIAL,
};

let gastosCache = [];   // última lista cargada (para buscar, editar y deshacer)
let catsCache = [];     // categorías
let categoriaForm = ""; // categoría elegida en los chips del formulario
let ultimoResumen = null; // último resumen del mes (para repintar al cambiar el presupuesto)

const fmtEuro     = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const fmtNumero   = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const fmtMesLargo = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" });
const fmtDiaCorto = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });

const r2 = (x) => Math.round(x * 100) / 100;

// iconos svg para acciones y toasts
const ICONO_PAPELERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';
const ICONO_LAPIZ    = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
const ICONO_CHECK    = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
const ICONO_ERROR    = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5v.5"/></svg>';

// ---------- utilidades de fecha ----------

function mesActual() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

function hoy() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function ayer() {
  const d = new Date(Date.now() - 86400000);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function parseFecha(f) { return new Date(f + "T00:00:00"); } // evita el desfase de zona horaria

function diasDelMes(mes) {
  const [y, m] = mes.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

// grupo por día: Hoy / Ayer / 14 dic
function etiquetaDia(f) {
  if (f === hoy()) return "Hoy";
  if (f === ayer()) return "Ayer";
  const s = fmtDiaCorto.format(parseFecha(f));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------- comunicación con la API ----------

async function api(ruta, opciones) {
  const resp = await fetch(ruta, opciones);
  if (!resp.ok) throw new Error("HTTP " + resp.status);
  return resp.json();
}

const cabeceraForm = { "Content-Type": "application/x-www-form-urlencoded" };

// ---------- carga de datos ----------

async function cargarCategorias() {
  catsCache = await api("/api/categorias");

  const selFiltro = $("#filtroCategoria");
  const filtroActual = selFiltro.value;
  selFiltro.innerHTML = '<option value="">Todas las categorías</option>';
  for (const c of catsCache) {
    selFiltro.insertAdjacentHTML("beforeend", `<option value="${c.id}">${escaparHtml(c.nombre)}</option>`);
  }
  selFiltro.value = filtroActual; // conservar el filtro que hubiera elegido

  // chips del formulario
  $("#chipsCategoria").innerHTML = catsCache.map((c) => `
    <button type="button" class="chip" role="radio" aria-checked="false" data-id="${c.id}">
      <span class="punto" style="background:${c.color}"></span>${escaparHtml(c.nombre)}
    </button>`).join("");
  if (!catsCache.some((c) => String(c.id) === String(categoriaForm))) {
    categoriaForm = catsCache.length ? String(catsCache[0].id) : "";
  }
  seleccionarChip(categoriaForm);
}

function seleccionarChip(id) {
  categoriaForm = String(id);
  document.querySelectorAll("#chipsCategoria .chip").forEach((b) => {
    const activa = b.dataset.id === String(id);
    b.classList.toggle("activa", activa);
    b.setAttribute("aria-checked", activa ? "true" : "false");
  });
}

async function cargarGastos() {
  const params = new URLSearchParams({ mes: estado.mes });
  if (estado.categoria) params.set("categoria", estado.categoria);
  gastosCache = await api("/api/gastos?" + params.toString());
  pintarLista(gastosCache);
}

async function cargarResumen() {
  const r = await api("/api/resumen?mes=" + estado.mes);
  ultimoResumen = r;
  pintarStats(r);
  pintarPresupuesto(r);
  pintarDona(r);
  pintarBarras(r);
  pintarCinta(r);
  pintarCompMes(r);
}

async function cargarPresupuesto() {
  const r = await api("/api/presupuesto");
  estado.presupuesto = r.presupuesto > 0 ? r.presupuesto : PRESUPUESTO_INICIAL;
}

async function cargarTodo() {
  await cargarPresupuesto();
  await Promise.all([cargarGastos(), cargarResumen()]);
}

// ---------- pintado del hero ----------

function pintarStats(r) {
  $("#statTotal").textContent = fmtEuro.format(r.total);
  $("#statNum").textContent = r.numero_gastos;
  const media = r.numero_gastos > 0 ? r.total / r.numero_gastos : 0;
  $("#statMedia").textContent = fmtEuro.format(media);
  const mayor = $("#statMayor");
  mayor.textContent = r.mayor_gasto > 0 ? fmtEuro.format(r.mayor_gasto) : "—";
  mayor.title = r.mayor_concepto || "";
}

function pintarPresupuesto(r) {
  const pct = estado.presupuesto > 0 ? (r.total / estado.presupuesto) * 100 : 0;
  const relleno = $("#presupuestoRelleno");
  relleno.style.width = Math.min(pct, 100) + "%";
  relleno.className = "presupuesto-relleno " + (pct >= 100 ? "coral" : pct >= 70 ? "amarillo" : "verde");
  $("#presupuestoTexto").textContent =
    Math.round(pct) + " % de " + fmtNumero.format(estado.presupuesto) + " €";
  $("#notaPresupuesto").textContent =
    "presupuesto: " + fmtNumero.format(estado.presupuesto) + " €/mes ✎";
}

// pastilla ▲/▼ con el mes anterior
async function pintarCompMes(r) {
  const pill = $("#compMes");
  const [y, m] = estado.mes.split("-").map(Number);
  const p = new Date(y, m - 2, 1);
  const mesPrev = p.getFullYear() + "-" + String(p.getMonth() + 1).padStart(2, "0");
  try {
    const anterior = await api("/api/resumen?mes=" + mesPrev);
    if (anterior.total > 0 && r.total > 0) {
      const delta = Math.round(((r.total - anterior.total) / anterior.total) * 100);
      const nombrePrev = fmtMesLargo.format(parseFecha(mesPrev + "-01")).replace(" de", "");
      pill.hidden = false;
      pill.textContent = (delta >= 0 ? "▲ " : "▼ ") + Math.abs(delta) + " % vs " + nombrePrev;
      pill.className = "comp-pill " + (delta >= 0 ? "sube" : "baja");
    } else {
      pill.hidden = true;
    }
  } catch {
    pill.hidden = true;
  }
}

// ---------- lista de gastos ----------

function pintarLista(gastos) {
  const ul = $("#listaGastos");
  const vacio = $("#vacio");
  $("#mesListaLabel").textContent = fmtMesLargo.format(parseFecha(estado.mes + "-01"));

  const visibles = estado.busqueda
    ? gastos.filter((g) => g.concepto.toLowerCase().includes(estado.busqueda))
    : gastos;

  ul.innerHTML = "";
  if (!visibles.length) {
    vacio.hidden = false;
    $("#vacioTexto").textContent = estado.busqueda
      ? "Sin resultados para «" + estado.busqueda + "»."
      : "No hay gastos este mes. ¡Añade el primero!";
    return;
  }
  vacio.hidden = true;

  let grupoActual = "";
  for (const g of visibles) {
    // cabecera del grupo del día
    if (g.fecha !== grupoActual) {
      grupoActual = g.fecha;
      const cab = document.createElement("li");
      cab.className = "grupo-dia";
      cab.textContent = etiquetaDia(g.fecha);
      ul.appendChild(cab);
    }
    const li = document.createElement("li");
    li.className = "gasto";
    li.innerHTML = `
      <span class="badge" style="background:${g.color}26;border-color:${g.color}99">${escaparHtml(g.categoria)}</span>
      <div class="gasto-info">
        <span class="gasto-concepto">${escaparHtml(g.concepto)}</span>
      </div>
      <span class="gasto-cantidad">${fmtEuro.format(g.cantidad)}</span>
      <span class="acciones">
        <button class="icono-btn editar" data-id="${g.id}" title="Editar" aria-label="Editar gasto">${ICONO_LAPIZ}</button>
        <button class="icono-btn peligro borrar" data-id="${g.id}" title="Eliminar" aria-label="Eliminar gasto">${ICONO_PAPELERA}</button>
      </span>`;
    ul.appendChild(li);
  }
}

// ---------- gráfico de dona ----------

function pintarDona(r) {
  const cont = $("#graficoCategoria");
  const leyenda = $("#leyendaCategoria");
  const datos = r.por_categoria.filter((d) => d.total > 0);

  if (!datos.length) {
    cont.innerHTML = '<p class="vacio-centrado">Aún no hay gastos este mes.</p>';
    leyenda.innerHTML = "";
    return;
  }

  const total = datos.reduce((s, d) => s + d.total, 0) || 1;
  const tam = 190, cx = tam / 2, cy = tam / 2, grosor = 26;
  const radio = tam / 2 - grosor / 2; // radio del trazo
  // +4 px por lado para que el contorno de tinta no se recorte
  const margen = 4;

  let svg = `<svg viewBox="${-margen} ${-margen} ${tam + margen * 2} ${tam + margen * 2}" class="donut-svg" role="img" aria-label="Gastos por categoría">`;
  svg += `<circle cx="${cx}" cy="${cy}" r="${radio}" fill="none" stroke="rgba(25,21,18,.08)" stroke-width="${grosor}"/>`;
  // doble contorno de tinta, como un dibujo a mano
  svg += `<circle cx="${cx}" cy="${cy}" r="${radio + grosor / 2 + 1}" fill="none" stroke="#191512" stroke-width="2"/>`;
  svg += `<circle cx="${cx}" cy="${cy}" r="${Math.max(radio - grosor / 2 - 1, 2)}" fill="none" stroke="#191512" stroke-width="2"/>`;

  let ang = 0; // radianes; 0 = las 12 en punto, en sentido horario
  for (const d of datos) {
    const frac = d.total / total;
    const ang2 = ang + frac * Math.PI * 2;
    const pct = Math.round(frac * 100);
    svg += `<path class="porcion" data-cat="${d.id}" data-nombre="${escaparHtml(d.nombre)}" data-total="${d.total}" ` +
           `d="${arco(cx, cy, radio, ang, ang2)}" fill="none" stroke="${d.color}" stroke-width="${grosor}"/>`;
    ang = ang2;
  }

  svg += `<text x="${cx}" y="${cy - 3}" text-anchor="middle" class="donut-total">${fmtEuro.format(total)}</text>`;
  svg += `<text x="${cx}" y="${cy + 17}" text-anchor="middle" class="donut-sub">total</text>`;
  svg += `</svg>`;
  cont.innerHTML = svg;

  // leyenda; al clic filtra la lista
  leyenda.innerHTML = datos.map((d) => `
    <div class="leyenda-item" data-cat="${d.id}">
      <span class="punto" style="background:${d.color}"></span>
      <span class="leyenda-nombre">${escaparHtml(d.nombre)}</span>
      <span class="leyenda-valor"><b>${Math.round((d.total / total) * 100)} %</b> · ${fmtEuro.format(d.total)}</span>
    </div>`).join("");

  // tooltip y resaltado cruzado dona ↔ leyenda
  const texto = (el) => `<b>${el.dataset.nombre}</b> · ${fmtEuro.format(parseFloat(el.dataset.total))} · ${Math.round(parseFloat(el.dataset.total) / total * 100)} %`;
  cont.querySelectorAll(".porcion").forEach((p) => {
    p.addEventListener("mousemove", (e) => { mostrarTooltip(texto(p), e); resaltarCategoria(p.dataset.cat, true); });
    p.addEventListener("mouseleave", () => { ocultarTooltip(); resaltarCategoria(p.dataset.cat, false); });
    p.addEventListener("click", () => alternarFiltro(p.dataset.cat));
  });
  leyenda.querySelectorAll(".leyenda-item").forEach((item) => {
    item.addEventListener("mouseenter", () => resaltarCategoria(item.dataset.cat, true));
    item.addEventListener("mouseleave", () => resaltarCategoria(item.dataset.cat, false));
    item.addEventListener("click", () => alternarFiltro(item.dataset.cat));
  });

  // animación de entrada; se salta si el usuario pide menos movimiento
  if (!reducido) {
    cont.querySelectorAll(".porcion").forEach((p, i) => {
      const len = p.getTotalLength();
      p.style.strokeDasharray = len;
      p.style.strokeDashoffset = len;
      p.style.transition = "stroke-dashoffset .6s ease " + i * 60 + "ms";
      requestAnimationFrame(() => { p.style.strokeDashoffset = "0"; });
    });
  }
}

// traza el arco de la dona; ángulo 0 = las 12, en sentido horario
function arco(cx, cy, r, a1, a2) {
  if (a2 - a1 >= Math.PI * 2 - 1e-6) { // una sola categoría = círculo completo
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r}`;
  }
  const x1 = cx + r * Math.sin(a1), y1 = cy - r * Math.cos(a1);
  const x2 = cx + r * Math.sin(a2), y2 = cy - r * Math.cos(a2);
  const grande = (a2 - a1) > Math.PI ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${grande} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function resaltarCategoria(cat, on) {
  document.querySelectorAll(`.porcion[data-cat="${cat}"], .leyenda-item[data-cat="${cat}"]`)
    .forEach((el) => el.classList.toggle("resalte", on));
}

// clic en porción o fila: filtra o quita el filtro
function alternarFiltro(cat) {
  estado.categoria = estado.categoria === String(cat) ? "" : String(cat);
  $("#filtroCategoria").value = estado.categoria;
  cargarGastos();
}

// ---------- gráfico de barras (todos los días del mes) ----------

function pintarBarras(r) {
  const cont = $("#graficoDia");

  const nDias = diasDelMes(estado.mes);
  const totales = new Map(r.por_dia.map((d) => [d.dia.slice(8), d.total])); // "YYYY-MM-DD" -> día
  const dias = Array.from({ length: nDias }, (_, i) => ({
    dia: String(i + 1),
    total: totales.get(String(i + 1)) || 0,
  }));

  const max = Math.max(...dias.map((d) => d.total), 0);
  if (max === 0) {
    cont.innerHTML = '<p class="vacio-centrado">Sin datos todavía.</p>';
    return;
  }

  const W = 340, H = 176;
  const padIzq = 32, padDer = 6, padArriba = 16, padAbajo = 22;
  const baseY = H - padAbajo;
  const altoUtil = baseY - padArriba;
  const slot = (W - padIzq - padDer) / nDias;
  const anchoBarra = Math.max(3, slot - 3);

  let svg = `<svg viewBox="0 0 ${W} ${H}" class="barras-svg" role="img" aria-label="Gasto día a día">`;
  // máximo en el eje Y
  svg += `<text x="${padIzq - 7}" y="${padArriba + 5}" text-anchor="end" class="eje">${Math.round(max)} €</text>`;

  dias.forEach((d, i) => {
    const x = padIzq + i * slot + (slot - anchoBarra) / 2;
    if (d.total <= 0) {
      // día sin gasto: rayita mínima para no mentir con el eje
      svg += `<rect x="${x.toFixed(1)}" y="${baseY - 3}" width="${anchoBarra.toFixed(1)}" height="3" rx="1.5" class="barra-cero"/>`;
    } else {
      const h = (d.total / max) * altoUtil;
      const y = baseY - h;
      svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${anchoBarra.toFixed(1)}" height="${h.toFixed(1)}" ` +
             `rx="3" class="barra" data-dia="${d.dia}" data-total="${d.total}" style="animation-delay:${i * 16}ms"/>`;
    }
    // etiquetas del eje X (1, 5, 10...)
    if (d.dia === "1" || Number(d.dia) % 5 === 0) {
      svg += `<text x="${(x + anchoBarra / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="eje">${d.dia}</text>`;
    }
  });

  svg += `<line x1="${padIzq - 2}" y1="${baseY}" x2="${W - 2}" y2="${baseY}" stroke="#191512" stroke-width="2"/>`;
  svg += `</svg>`;
  cont.innerHTML = svg;

  // tooltip al pasar por barra
  cont.querySelectorAll(".barra").forEach((barra) => {
    const fecha = estado.mes + "-" + barra.dataset.dia.padStart(2, "0");
    const texto = `<b>${fmtDiaCorto.format(parseFecha(fecha))}</b> · ${fmtEuro.format(parseFloat(barra.dataset.total))}`;
    barra.addEventListener("mousemove", (e) => mostrarTooltip(texto, e));
    barra.addEventListener("mouseleave", ocultarTooltip);
  });
}

// escapa para no meter HTML suelto en innerHTML
function escaparHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

// ---------- cinta desplegable (resumen útil del mes) ----------

function pintarCinta(r) {
  const inner = $("#cintaInner");
  let texto;
  if (r.total <= 0) {
    texto = "SIN GASTOS ESTE MES ✕ AÑADE EL PRIMERO ✕ ";
  } else {
    const top = r.por_categoria[0];
    const dias = estado.mes === mesActual() ? new Date().getDate() : diasDelMes(estado.mes);
    texto =
      "MAYOR GASTO: " + r.mayor_concepto.toUpperCase() + " — " + fmtEuro.format(r.mayor_gasto) + " ✕ " +
      "CATEGORÍA TOP: " + top.nombre.toUpperCase() + " — " + fmtEuro.format(top.total) + " ✕ " +
      "MEDIA DIARIA: " + fmtEuro.format(r2(r.total / dias)) + " ✕ " +
      "PRESUPUESTO USADO: " + Math.round((r.total / estado.presupuesto) * 100) + " % ✕ ";
  }
  // dos copias seguidas para que el bucle se vea continuo
  inner.innerHTML = "<span>" + escaparHtml(texto) + "</span><span>" + escaparHtml(texto) + "</span>";
}

// ---------- navegación por meses ----------

function actualizarMesLabel() {
  const label = fmtMesLargo.format(parseFecha(estado.mes + "-01"));
  $("#mesLabel").textContent = label.charAt(0).toUpperCase() + label.slice(1);
  $("#heroMes").textContent = estado.mes;
  $("#btnHoy").hidden = estado.mes === mesActual();
}

function cambiarMes(delta) {
  const [y, m] = estado.mes.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  estado.mes = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  actualizarMesLabel();
  cargarTodo();
}

// ---------- tooltip flotante ----------

function mostrarTooltip(html, ev) {
  const tip = $("#tooltip");
  tip.innerHTML = html;
  tip.hidden = false;
  const x = Math.min(ev.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
  const y = Math.max(ev.clientY - tip.offsetHeight - 10, 8);
  tip.style.left = x + "px";
  tip.style.top = y + "px";
}

function ocultarTooltip() { $("#tooltip").hidden = true; }

// ---------- modal de confirmación ----------

let resolverModal = null;

function pedirConfirmacion(titulo, texto) {
  $("#modalTitulo").textContent = titulo;
  $("#modalTexto").textContent = texto;
  $("#modalFondo").hidden = false;
  $("#btnConfirmarModal").focus();
  return new Promise((resolver) => { resolverModal = resolver; });
}

function cerrarModal(valor) {
  $("#modalFondo").hidden = true;
  if (resolverModal) { resolverModal(valor); resolverModal = null; }
}

// ---------- avisos flotantes ----------

// TODO: limitar cuántos toasts se apilan a la vez
function toast(mensaje, tipo = "ok", opciones = {}) {
  const div = document.createElement("div");
  div.className = "toast " + tipo;
  div.innerHTML = (tipo === "error" ? ICONO_ERROR : ICONO_CHECK) + "<span>" + escaparHtml(mensaje) + "</span>";
  if (opciones.accion) {
    const btn = document.createElement("button");
    btn.className = "toast-accion";
    btn.textContent = opciones.accion;
    btn.addEventListener("click", () => { div.remove(); if (opciones.alPulsar) opciones.alPulsar(); });
    div.appendChild(btn);
  }
  $("#toast").appendChild(div);
  const duracion = opciones.accion ? 6000 : 2600;
  setTimeout(() => {
    div.classList.add("salir");
    setTimeout(() => div.remove(), 320);
  }, duracion);
}

// ---------- validación en línea del formulario ----------

function limpiarErrores() {
  $("#concepto").classList.remove("error");
  $("#cantidad").classList.remove("error");
  ["errorConcepto", "errorCantidad", "errorCategoria"].forEach((id) => { $("#" + id).hidden = true; });
}

function marcarError(campoId, spanId, mensaje) {
  if (campoId) $("#" + campoId).classList.add("error");
  const span = $("#" + spanId);
  span.textContent = mensaje;
  span.hidden = false;
}

// ---------- edición de gastos ----------

function iniciarEdicion(id) {
  const g = gastosCache.find((x) => String(x.id) === String(id));
  if (!g) return;
  estado.editando = g.id;
  $("#concepto").value = g.concepto;
  $("#cantidad").value = g.cantidad;
  $("#fecha").value = g.fecha;
  seleccionarChip(g.categoria_id);
  $("#btnEnviar").textContent = "Guardar cambios";
  $("#btnCancelarEdicion").hidden = false;
  limpiarErrores();
  $("#formGasto").scrollIntoView({ behavior: "smooth", block: "center" });
  $("#concepto").focus();
}

function salirEdicion() {
  estado.editando = null;
  $("#btnEnviar").textContent = "Añadir gasto";
  $("#btnCancelarEdicion").hidden = true;
  $("#formGasto").reset();
  $("#fecha").value = hoy();
  limpiarErrores();
  if (catsCache.length) seleccionarChip(catsCache[0].id);
}

// ---------- edición del presupuesto ----------

function modoPresupuesto(activo) {
  $("#presupuesto").classList.toggle("editando", activo);
  if (activo) {
    const input = $("#inputPresupuesto");
    input.value = estado.presupuesto;
    input.focus();
    input.select();
  }
}

async function guardarPresupuestoUI(e) {
  e.preventDefault();
  const texto = $("#inputPresupuesto").value.trim();
  const valor = parseFloat(texto.replace(",", "."));
  if (!texto || isNaN(valor) || valor <= 0) {
    toast("Introduce un presupuesto mayor que 0.", "error");
    return;
  }
  try {
    const datos = await api("/api/presupuesto", {
      method: "PUT",
      headers: cabeceraForm,
      body: new URLSearchParams({ presupuesto: String(valor) }).toString(),
    });
    if (datos.ok === false) throw new Error(datos.error);
    estado.presupuesto = r2(valor);
    toast("Presupuesto actualizado ✓");
    modoPresupuesto(false);
    // repinto con el último resumen, sin recargar todo
    if (ultimoResumen) {
      pintarPresupuesto(ultimoResumen);
      pintarCinta(ultimoResumen);
    }
  } catch (err) {
    toast(err.message, "error");
  }
}

// ---------- borrar (con modal y deshacer) ----------

async function borrarGastoUI(id) {
  const g = gastosCache.find((x) => String(x.id) === String(id));
  if (!g) return;
  const confirmado = await pedirConfirmacion(
    "¿Eliminar gasto?",
    g.concepto + " — " + fmtEuro.format(g.cantidad)
  );
  if (!confirmado) return;
  try {
    await api("/api/gastos/" + id, { method: "DELETE" });
    toast("Gasto eliminado", "ok", {
      accion: "Deshacer",
      alPulsar: async () => {
        try {
          await api("/api/gastos", {
            method: "POST",
            headers: cabeceraForm,
            body: new URLSearchParams({
              concepto: g.concepto, cantidad: g.cantidad,
              categoria_id: g.categoria_id, fecha: g.fecha,
            }).toString(),
          });
          toast("Gasto restaurado ✓");
          await cargarTodo();
        } catch (err) { toast(err.message, "error"); }
      },
    });
    await cargarTodo();
  } catch (err) {
    toast(err.message, "error");
  }
}

// ---------- eventos ----------

function init() {
  // Alta / edición de gastos
  $("#formGasto").addEventListener("submit", async (e) => {
    e.preventDefault();
    limpiarErrores();

    const concepto = $("#concepto").value.trim();
    const cantidadTexto = $("#cantidad").value.trim();
    const cantidad = parseFloat(cantidadTexto.replace(",", "."));

    let valido = true;
    if (!concepto) { marcarError("concepto", "errorConcepto", "Escribe un concepto."); valido = false; }
    if (!cantidadTexto || isNaN(cantidad) || cantidad <= 0) {
      marcarError("cantidad", "errorCantidad", "Introduce un importe mayor que 0."); valido = false;
    }
    if (!categoriaForm) { marcarError(null, "errorCategoria", "Elige una categoría."); valido = false; }
    if (!valido) return;

    const datos = new URLSearchParams({
      concepto, cantidad: String(cantidad),
      categoria_id: categoriaForm,
      fecha: $("#fecha").value || hoy(),
    });

    try {
      if (estado.editando) {
        await api("/api/gastos/" + estado.editando, { method: "PUT", headers: cabeceraForm, body: datos.toString() });
        toast("Gasto actualizado ✓");
        salirEdicion();
      } else {
        await api("/api/gastos", { method: "POST", headers: cabeceraForm, body: datos.toString() });
        toast("Gasto añadido ✓");
        $("#concepto").value = "";
        $("#cantidad").value = "";
        $("#fecha").value = hoy();
      }
      await cargarTodo();
    } catch (err) {
      toast(err.message, "error");
    }
  });

  $("#btnCancelarEdicion").addEventListener("click", salirEdicion);

  // Presupuesto mensual: botón ✎, guardar y cancelar
  $("#btnEditarPresupuesto").addEventListener("click", () => modoPresupuesto(true));
  $("#formPresupuesto").addEventListener("submit", guardarPresupuestoUI);
  $("#btnCancelarPresupuesto").addEventListener("click", () => modoPresupuesto(false));

  // Chips de categoría del formulario
  $("#chipsCategoria").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (chip) seleccionarChip(chip.dataset.id);
  });

  // delegación de eventos para editar y borrar
  $("#listaGastos").addEventListener("click", (e) => {
    const borrar = e.target.closest(".borrar");
    const editar = e.target.closest(".editar");
    if (borrar) borrarGastoUI(borrar.dataset.id);
    else if (editar) iniciarEdicion(editar.dataset.id);
  });

  // Búsqueda rápida y filtro de categoría
  $("#buscar").addEventListener("input", (e) => {
    estado.busqueda = e.target.value.trim().toLowerCase();
    pintarLista(gastosCache);
  });

  $("#filtroCategoria").addEventListener("change", (e) => {
    estado.categoria = e.target.value;
    cargarGastos();
  });

  // Estado vacío: llevar el foco al formulario
  $("#btnPrimerGasto").addEventListener("click", () => {
    $("#formGasto").scrollIntoView({ behavior: "smooth", block: "center" });
    $("#concepto").focus();
  });

  // Navegación por meses + botón "Hoy"
  $("#mesAnt").addEventListener("click", () => cambiarMes(-1));
  $("#mesSig").addEventListener("click", () => cambiarMes(1));
  $("#btnHoy").addEventListener("click", () => {
    estado.mes = mesActual();
    actualizarMesLabel();
    cargarTodo();
  });

  // Modal: cancelar, confirmar, clic fuera y Escape
  $("#btnCancelarModal").addEventListener("click", () => cerrarModal(false));
  $("#btnConfirmarModal").addEventListener("click", () => cerrarModal(true));
  $("#modalFondo").addEventListener("click", (e) => { if (e.target === e.currentTarget) cerrarModal(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#modalFondo").hidden) cerrarModal(false);
    else if ($("#presupuesto").classList.contains("editando")) modoPresupuesto(false);
  });

  $("#fecha").value = hoy();
  actualizarMesLabel();
}

// ---------- arranque ----------

document.addEventListener("DOMContentLoaded", async () => {
  init();
  try {
    await cargarCategorias();
    await cargarTodo();
  } catch (err) {
    toast("No se pudieron cargar los datos. ¿Está arrancado el servidor?", "error");
  }
});