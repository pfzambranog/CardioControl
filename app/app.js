// ==========================================================
// CONTROL DE PRESIÓN ARTERIAL - CARDIO CONTROL v2
// Archivo: app.js
// ==========================================================

let CONFIG = { PACIENTE: "", DOCTOR: "" };
const RUTA_DATOS_FIJOS = "assets/js/datos_fijos.json";
const RUTA_LIMITES          = "assets/js/limites.json";
const RUTA_LOGO_BASE64            = "assets/images/logo_base64.txt";

let LIMITES = null;
let LOGO_BASE64 = null;
let registros = [];
let graficoPresion, graficoPulso;
const { jsPDF } = window.jspdf;

// ==========================================================
// FIREBASE - INICIALIZACIÓN GRADUAL
// ==========================================================

let db = null;
const FIREBASE_CONFIGURACION = {
  apiKey: "AIzaSyBmzYPFA3eveQlCndfelxAt412eX0cbxOg",
  authDomain: "cardioolguita.firebaseapp.com",
  projectId: "cardioolguita",
  storageBucket: "cardioolguita.firebasestorage.app",
  messagingSenderId: "612909093933",
  appId: "1:612909093933:web:847c2e410dca1a61a654a4"
};

if (FIREBASE_CONFIGURACION) {
    try {
        const app = firebase.initializeApp(FIREBASE_CONFIGURACION);
        db = firebase.firestore(app);
        console.log("? Firebase conectado");
    } catch (e) {
        console.warn("?? Firebase ya inicializado o no disponible");
    }
}

async function cargarLimitesJSON() {
    LIMITES = null;
    try {
        const respuesta = await fetch(RUTA_LIMITES, { cache: "no-store" });
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const datos = await respuesta.json();
        // Se admite el nombre con o sin acento para compatibilidad.
        const diastolica = datos.diastolica || datos["diastólica"];
        const nuevos = {
            sistolica: datos.sistolica,
            diastolica,
            pulsaciones: datos.pulsaciones
        };
        for (const [nombre, rango] of Object.entries(nuevos)) {
            if (!rango || typeof rango.bajo !== "number" ||
                typeof rango.alto !== "number" ||
                !Number.isFinite(rango.bajo) || !Number.isFinite(rango.alto) ||
                rango.bajo >= rango.alto) {
                throw new Error(`Límites inválidos para ${nombre}`);
            }
        }
        LIMITES = nuevos;
        console.log("Límites cargados correctamente");
    } catch (error) {
        console.warn("No se pudieron cargar los límites; se muestran barras neutras:", error);
    }
}



async function cargarLogoBase64() {
    try {
        const respuesta = await fetch(
            RUTA_LOGO_BASE64,
            { cache: "no-store" }
        );

        if (!respuesta.ok) {
            throw new Error(
                "No se encontró logo_base64.txt"
            );
        }

        const contenido = (await respuesta.text()).trim();

        if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=\s]+$/.test(contenido)) {
            throw new Error("Formato Base64 del logotipo no válido");
        }

        LOGO_BASE64 = contenido;

        console.log("Logotipo cargado correctamente");

    } catch (error) {
        LOGO_BASE64 = null;
        console.warn(
            "No fue posible cargar el logotipo:",
            error.message
        );
    }
}
	
document.addEventListener("DOMContentLoaded", async function() {
    console.log("DOM cargado - iniciando aplicación");
    
    mostrarFechaHoy();
    establecerLimitesFecha();
    
    await cargarDatosFijosJSON();
	// Ajuste de carga de limites y logo txt
	
    await cargarLimitesJSON();
    await cargarLogoBase64();
	// fin Ajuste de carga de limites y logo txt

    cargarLocalStorage();
    
    asignarEventos();
    renderizarTabla();
    calcularEstadisticasSemana();
    dibujarGraficos();
    
    escucharRegistrosEnTiempoReal();
});

// ===================== FECHA DEL DIA =====================
function mostrarFechaHoy() {
    const hoy = new Date();
    const opciones = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    const fechaFormateada = hoy.toLocaleDateString('es-MX', opciones);
    
    const elemento = document.getElementById("fechaHoy");
    if (elemento) {
        elemento.textContent = fechaFormateada;
    }
}

// ===================== LIMITES DE FECHA =====================
function establecerLimitesFecha() {
    const hoy = new Date();
    const hace30Dias = new Date();
    hace30Dias.setDate(hoy.getDate() - 30);
    
    const hoyStr = hoy.toISOString().split('T')[0];
    const hace30Str = hace30Dias.toISOString().split('T')[0];
    
    const campoFecha = document.getElementById("fecha");
    if (campoFecha) {
        campoFecha.max = hoyStr;
        campoFecha.min = hace30Str;
        campoFecha.value = hoyStr;
    }
}

// ===================== VALIDAR FECHA =====================
function validarRangoFecha(fechaIngresada) {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const hace30Dias = new Date();
    hace30Dias.setDate(hoy.getDate() - 30);
    hace30Dias.setHours(0, 0, 0, 0);
    const fecha = new Date(fechaIngresada);
    fecha.setHours(0, 0, 0, 0);
    
    if (fecha > hoy) {
        alert("No se permiten fechas superiores a la de hoy");
        return false;
    }
    if (fecha < hace30Dias) {
        alert("Solo se permiten registros de los últimos 30 días");
        return false;
    }
    return true;
}

// ===================== CARGAR DATOS FIJOS =====================

async function cargarDatosFijosJSON() {
    try {
        const respuesta = await fetch(RUTA_DATOS_FIJOS, { cache: "no-store" });
        if (!respuesta.ok) throw new Error("Archivo no encontrado");
        const datos = await respuesta.json();
        if (datos.config && datos.config.length > 0) {
            CONFIG.PACIENTE = datos.config[0].paciente || "";
            CONFIG.DOCTOR = (datos.config[0].doctor || "").trim();
        }
    } catch (error) {
        console.warn("?? No se pudo leer datos_fijos.json");
    }
    
    const guardadoLocal = localStorage.getItem("cardioConfig");
    if (guardadoLocal) {
        const datosLS = JSON.parse(guardadoLocal);
        CONFIG.PACIENTE = datosLS.paciente;
        CONFIG.DOCTOR = datosLS.doctor;
    }
    
    actualizarCamposEncabezado();
}

function actualizarCamposEncabezado() {
    const paciente = document.getElementById("entradaPaciente");
    const doctor = document.getElementById("entradaDoctor");
    if (paciente) paciente.value = CONFIG.PACIENTE;
    if (doctor) doctor.value = CONFIG.DOCTOR;
}

// ===================== ACTUALIZAR DATOS FIJOS =====================

function descargarDatosFijosActualizados() {
    const nuevoPaciente = document.getElementById("entradaPaciente").value.trim();
    const nuevoDoctor = document.getElementById("entradaDoctor").value.trim();

    if (!nuevoPaciente) {
        alert("El nombre del paciente no puede estar vacío");
        return;
    }

    localStorage.setItem("cardioConfig", JSON.stringify({
        paciente: nuevoPaciente,
        doctor: nuevoDoctor
    }));

    const contenido = JSON.stringify({
        config: [{
            paciente: nuevoPaciente,
            doctor: nuevoDoctor
        }]
    }, null, 2);

    const blob = new Blob([contenido], {
        type: "application/json"
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = "datos_fijos.json";

    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    URL.revokeObjectURL(url);

    alert(
        "✅ Configuración actualizada correctamente.\n\n" +
        "Se ha descargado el archivo datos_fijos.json.\n\n" +
        "IMPORTANTE:\n" +
        "Reemplaza manualmente el archivo ubicado en:\n\n" +
        "Cardio/assets/js/datos_fijos.json"
    );
}

// ===================== LOCALSTORAGE =====================
function guardarLocalStorage() {
    if (!registros) registros = [];
    localStorage.setItem("cardioRegistros", JSON.stringify(registros));
    console.log(`?? Guardados ${registros.length} registros`);
}

function cargarLocalStorage() {
    const datos = localStorage.getItem("cardioRegistros");
    if (datos) {
        try {
            registros = JSON.parse(datos);
            console.log(`? ${registros.length} registros cargados desde localStorage`);
        } catch (e) {
            console.error("?? Error al cargar registros, iniciando vacío");
            registros = [];
        }
    } else {
        registros = [];
        console.log("?? Sin registros previos - iniciando vacío");
    }
}

// ===================== EVENTOS =====================
function asignarEventos() {
    const form = document.getElementById("formRegistro");
    const btnCancelar = document.getElementById("btnCancelar");
    const btnPDF = document.getElementById("btnGenerarPDF");
    const btnActualizar = document.getElementById("btnActualizarDatos");
    const btnImportar = document.getElementById("btnImportar");
    
    if (form) form.addEventListener("submit", guardarRegistro);
    if (btnCancelar) btnCancelar.addEventListener("click", limpiarFormulario);
    if (btnPDF) btnPDF.addEventListener("click", generarPDF);
    if (btnActualizar) btnActualizar.addEventListener("click", descargarDatosFijosActualizados);
    if (btnImportar) btnImportar.addEventListener("click", importarJSON);
}

// ===================== VALIDACION =====================
function validarCampos() {
    const fecha = document.getElementById("fecha").value;
    const turno = document.getElementById("turno").value;
    const sistolica = parseInt(document.getElementById("sistolica").value);
    const diastolica = parseInt(document.getElementById("diastolica").value);
    const pulso = parseInt(document.getElementById("pulso").value);
    
    if (!validarRangoFecha(fecha)) return null;
    if (!turno) { alert("Selecciona un turno"); return null; }
    if (isNaN(sistolica) || sistolica < 60 || sistolica > 250) {
        alert("Sistólica debe estar entre 60 y 250"); return null;
    }
    if (isNaN(diastolica) || diastolica < 30 || diastolica > 150) {
        alert("Diastólica debe estar entre 30 y 150"); return null;
    }
    if (isNaN(pulso) || pulso < 30 || pulso > 220) {
        alert("Pulso debe estar entre 30 y 220"); return null;
    }
    
    return { fecha, turno, sistolica, diastolica, pulso };
}

// ===================== GUARDAR REGISTRO =====================
function guardarRegistro(e) {
    e.preventDefault();
    const datos = validarCampos();
    if (!datos) return;
    
    const duplicado = registros.some(r => r.fecha === datos.fecha && r.turno === datos.turno);
    if (duplicado) {
        alert("Ya existe un registro para esta fecha y turno");
        return;
    }
    
    registros.push({ id: Date.now(), ...datos });
    guardarLocalStorage();
    
    if (db) {
        db.collection("registros").add({
            fecha: datos.fecha,
            turno: datos.turno,
            sistolica: datos.sistolica,
            diastolica: datos.diastolica,
            pulso: datos.pulso,
            fechaSubida: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(error => console.warn("?? Firebase no disponible"));
    }
    
    generarJSONMensual(datos.fecha);
    limpiarFormulario();
    renderizarTabla();
    calcularEstadisticasSemana();
    dibujarGraficos();
    alert("? Registro guardado correctamente");
}

// ===================== FIREBASE ESCUCHA =====================
function escucharRegistrosEnTiempoReal() {
    if (!db) return;
    
    db.collection("registros").orderBy("fecha", "desc").onSnapshot({ includeMetadataChanges: true }, 
        (snapshot) => {
            if (snapshot.metadata.fromCache) return;
            registros = [];
            snapshot.forEach((doc) => {
                registros.push({
                    id: doc.id,
                    fecha: doc.data().fecha,
                    turno: doc.data().turno,
                    sistolica: doc.data().sistolica,
                    diastolica: doc.data().diastolica,
                    pulso: doc.data().pulso
                });
            });
            guardarLocalStorage();
            renderizarTabla();
            calcularEstadisticasSemana();
            dibujarGraficos();
        }, 
        (error) => {
            console.warn("?? Firebase sin conexión — datos locales intactos");
        }
    );
}

function limpiarFormulario() {
    const form = document.getElementById("formRegistro");
    if (form) form.reset();
    establecerLimitesFecha();
}

// ===================== GENERAR JSON MENSUAL =====================
function generarJSONMensual(fechaRegistro) {
    const anioMes = fechaRegistro.substring(0, 7);
    const nombreArchivo = `cardio-${anioMes}.json`;
    const registrosMes = registros.filter(r => r.fecha.startsWith(anioMes));
    
    const contenido = JSON.stringify(registrosMes.map(r => ({
        fecha: r.fecha,
        turno: r.turno,
        sistolica: r.sistolica.toString(),
        diastolica: r.diastolica.toString(),
        pulso: r.pulso.toString()
    })), null, 2);
    
    const blob = new Blob([contenido], { type: "application/json; charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    console.log("?? Descargado:", nombreArchivo);
}

// ===================== IMPORTAR JSON DE RESPALDO =====================
function importarJSON() {
    const input = document.getElementById("archivoJson");
    const archivo = input.files[0];
    if (!archivo) {
        alert("Selecciona un archivo JSON primero");
        return;
    }
    
    const lector = new FileReader();
    lector.onload = function(e) {
        try {
            const datosImportados = JSON.parse(e.target.result);
            if (!Array.isArray(datosImportados)) throw new Error("Formato inválido");
            
            let nuevos = 0, existentes = 0;
            datosImportados.forEach(item => {
                if (!item.fecha || !item.turno) return;
                const existe = registros.some(r => r.fecha === item.fecha && r.turno === item.turno);
                if (!existe) {
                    registros.push({
                        id: Date.now() + Math.random(),
                        fecha: item.fecha,
                        turno: item.turno,
                        sistolica: parseInt(item.sistolica),
                        diastolica: parseInt(item.diastolica),
                        pulso: parseInt(item.pulso)
                    });
                    nuevos++;
                } else {
                    existentes++;
                }
            });
            
            guardarLocalStorage();
            renderizarTabla();
            calcularEstadisticasSemana();
            dibujarGraficos();
            alert(`? Importación completada:\n${nuevos} registros nuevos\n${existentes} ya existentes`);
        } catch (err) {
            alert("? Error: " + err.message);
        }
    };
    lector.readAsText(archivo, "utf-8");
}

// ===================== RENDERIZAR TABLA (ÚLTIMOS 7 DÍAS) =====================
function renderizarTabla() {
    const cuerpo = document.getElementById("cuerpoTabla");
    if (!cuerpo) return;
    cuerpo.innerHTML = "";
    
    const hoy = new Date();
    const hace7Dias = new Date(hoy);
    hace7Dias.setDate(hoy.getDate() - 7);
    hace7Dias.setHours(0, 0, 0, 0);
    
    const registrosSemana = registros.filter(r => {
        const fechaRegistro = new Date(r.fecha);
        return fechaRegistro >= hace7Dias;
    });
    
    const ordenados = [...registrosSemana].sort((a, b) => {
        const fechaDiff = new Date(a.fecha) - new Date(b.fecha);
        if (fechaDiff !== 0) return fechaDiff;
        const ordenTurno = { "Mañana": 1, "Tarde": 2, "Noche": 3 };
        return (ordenTurno[a.turno] || 0) - (ordenTurno[b.turno] || 0);
    });
    
    ordenados.forEach(reg => {
        const fila = document.createElement("tr");
        fila.innerHTML = `
            <td>${reg.fecha}</td>
            <td>${reg.turno}</td>
            <td>${reg.sistolica}</td>
            <td>${reg.diastolica}</td>
            <td>${reg.pulso}</td>
            <td>
                <button class="btn-eliminar" onclick="eliminarRegistro('${reg.id}')">Eliminar</button>
            </td>
        `;
        cuerpo.appendChild(fila);
    });
    
    if (ordenados.length === 0) {
        cuerpo.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:15px;">Sin registros en los últimos 7 días</td></tr>`;
    }
}


window.eliminarRegistro = function(id) {
    if (!confirm("¿Eliminar este registro?")) return;
    registros = registros.filter(r => r.id != id);
    guardarLocalStorage();
    renderizarTabla();
    calcularEstadisticasSemana();
    dibujarGraficos();
};


// ===================== CALCULAR ESTADISTICAS =====================
function calcularEstadisticasSemana() {
    const hoy = new Date();
    const hace7Dias = new Date(hoy);
    hace7Dias.setDate(hoy.getDate() - 7);
    
    const registrosSemana = registros.filter(r => new Date(r.fecha) >= hace7Dias);
    
    if (registrosSemana.length === 0) {
        document.getElementById("promSis").textContent = "0";
        document.getElementById("promDia").textContent = "0";
        document.getElementById("promPul").textContent = "0";
        document.getElementById("maxSis").textContent = "0";
        document.getElementById("maxDia").textContent = "0";
        document.getElementById("maxPul").textContent = "0";
        document.getElementById("minSis").textContent = "0";
        document.getElementById("minDia").textContent = "0";
        document.getElementById("minPul").textContent = "0";
        return;
    }
    
    const sumSis = registrosSemana.reduce((s, r) => s + r.sistolica, 0);
    const sumDia = registrosSemana.reduce((s, r) => s + r.diastolica, 0);
    const sumPul = registrosSemana.reduce((s, r) => s + r.pulso, 0);
    
    document.getElementById("promSis").textContent = Math.round(sumSis / registrosSemana.length);
    document.getElementById("promDia").textContent = Math.round(sumDia / registrosSemana.length);
    document.getElementById("promPul").textContent = Math.round(sumPul / registrosSemana.length);
    
    document.getElementById("maxSis").textContent = Math.max(...registrosSemana.map(r => r.sistolica));
    document.getElementById("maxDia").textContent = Math.max(...registrosSemana.map(r => r.diastolica));
    document.getElementById("maxPul").textContent = Math.max(...registrosSemana.map(r => r.pulso));
    
    document.getElementById("minSis").textContent = Math.min(...registrosSemana.map(r => r.sistolica));
    document.getElementById("minDia").textContent = Math.min(...registrosSemana.map(r => r.diastolica));
    document.getElementById("minPul").textContent = Math.min(...registrosSemana.map(r => r.pulso));
}

// ===================== GRAFICOS =====================
function dibujarGraficos() {
    const hoy = new Date();
    const hace7Dias = new Date(hoy);
    hace7Dias.setDate(hoy.getDate() - 6);
    
    const etiquetas = [];
    const datosSis = [];
    const datosDia = [];
    const datosPul = [];
    
    for (let i = 0; i < 7; i++) {
        const fecha = new Date(hoy);
        fecha.setDate(hoy.getDate() - 6 + i);
        const fechaStr = fecha.toISOString().split('T')[0];
        etiquetas.push(fecha.toLocaleDateString('es-MX', { weekday: 'short' }));
        
        const registrosDia = registros.filter(r => r.fecha === fechaStr);
        if (registrosDia.length > 0) {
            datosSis.push(Math.max(...registrosDia.map(r => r.sistolica)));
            datosDia.push(Math.max(...registrosDia.map(r => r.diastolica)));
            datosPul.push(Math.max(...registrosDia.map(r => r.pulso)));
        } else {
            datosSis.push(null);
            datosDia.push(null);
            datosPul.push(null);
        }
    }
    
    if (graficoPresion) graficoPresion.destroy();
    if (graficoPulso) graficoPulso.destroy();
    
    const ctx1 = document.getElementById("graficoPresion").getContext("2d");
    graficoPresion = new Chart(ctx1, {
        type: "bar",
        data: {
            labels: etiquetas,
            datasets: [
                { label: "Sistólica", data: datosSis, backgroundColor: datosSis.map(v => obtenerColorMedicion(v, LIMITES?.sistolica)) },
                { label: "Diastólica", data: datosDia, backgroundColor: datosDia.map(v => obtenerColorMedicion(v, LIMITES?.diastolica, "#3b82f6")) }
            ]
        },
        options: {
            responsive: true,
            scales: {
                y: { beginAtZero: true }
            }
        }
    });
    
    const ctx2 = document.getElementById("graficoPulso").getContext("2d");
    graficoPulso = new Chart(ctx2, {
        type: "bar",
        data: {
            labels: etiquetas,
            datasets: [
                { label: "Pulsaciones", data: datosPul, backgroundColor: datosPul.map(v => obtenerColorMedicion(v, LIMITES?.pulsaciones)) }
            ]
        },
        options: {
            responsive: true,
            scales: {
                y: { beginAtZero: true }
            }
        }
    });
}

// ===================== GENERAR PDF =====================

async function generarPDF() {
    const mesSeleccionado = parseInt(document.getElementById("reporteMes").value);
    const anioSeleccionado = parseInt(document.getElementById("reporteAnio").value);
   

   
    const nombreMes = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
    ][mesSeleccionado - 1];
    
    // El PDF toma los datos del archivo mensual exportado, no del estado de Firebase.
    const rutaMes = `assets/datos/cardio-${anioSeleccionado}-${String(mesSeleccionado).padStart(2, "0")}.json`;
    let registrosMes;
    try {
        const respuesta = await fetch(rutaMes, { cache: "no-store" });
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const contenido = await respuesta.json();
        if (!Array.isArray(contenido)) throw new Error("El JSON debe contener un arreglo de registros");
        registrosMes = contenido.filter(r => typeof r.fecha === "string" &&
            r.fecha.startsWith(`${anioSeleccionado}-${String(mesSeleccionado).padStart(2, "0")}-`));
    } catch (error) {
        console.error("Error leyendo el archivo mensual:", error);
        alert(`No se pudo leer ${rutaMes}. Coloca el JSON en assets/datos y vuelve a emitir el reporte.`);
        return;
    }

    const ultimoDia = new Date(anioSeleccionado, mesSeleccionado, 0).getDate();
    
    const datosPorFecha = {};
    for (let dia = 1; dia <= ultimoDia; dia++) {
        const fechaStr = `${anioSeleccionado}-${String(mesSeleccionado).padStart(2,'0')}-${String(dia).padStart(2,'0')}`;
        datosPorFecha[fechaStr] = {
            Mañana: { sistolica: "", diastolica: "", pulso: "" },
            Tarde: { sistolica: "", diastolica: "", pulso: "" },
            Noche: { sistolica: "", diastolica: "", pulso: "" }
        };
    }
    
    registrosMes.forEach(r => {
        if (datosPorFecha[r.fecha]) {
            const turnoNormalizado = String(r.turno || "").normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "").toLowerCase();
            const turno = turnoNormalizado === "manana" ? "Mañana" :
                turnoNormalizado === "tarde" ? "Tarde" :
                turnoNormalizado === "noche" ? "Noche" : null;
            if (!turno) return;
            datosPorFecha[r.fecha][turno] = {
                sistolica: r.sistolica,
                diastolica: r.diastolica,
                pulso: r.pulso
            };
        }
    });
    
    const todosValores = {
        sistolica: [], diastolica: [], pulso: []
    };
    registrosMes.forEach(r => {
        if (r.sistolica !== "" && Number.isFinite(Number(r.sistolica)))
            todosValores.sistolica.push(Number(r.sistolica));
        if (r.diastolica !== "" && Number.isFinite(Number(r.diastolica)))
            todosValores.diastolica.push(Number(r.diastolica));
        if (r.pulso !== "" && Number.isFinite(Number(r.pulso)))
            todosValores.pulso.push(Number(r.pulso));
    });
    
    const calcular = arr => {
        if (arr.length === 0) return { prom: 0, max: 0, min: 0 };
        return {
            prom: Math.round(arr.reduce((a,b)=>a+b,0)/arr.length),
            max: Math.max(...arr),
            min: Math.min(...arr)
        };
    };
    
    const statsSis = calcular(todosValores.sistolica);
    const statsDia = calcular(todosValores.diastolica);
    const statsPul = calcular(todosValores.pulso);
    
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    if (LOGO_BASE64) {
        try { doc.addImage(LOGO_BASE64, "JPEG", 16, 10, 35, 15); }
        catch (error) { console.warn("No se pudo insertar el logotipo:", error); }
    }
    
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("", 14, 15);

    // --- ENCABEZADO CON LOGO (cargado desde archivo externo) ---
	  


    doc.setFontSize(18);
    doc.text("CONTROL DE PRESION ARTERIAL", 90, 20);
    
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    const fechaGeneracion = new Date().toLocaleDateString('es-MX');
    doc.text(`Fecha: ${fechaGeneracion}`, 230, 15);
    
    doc.setFont("helvetica", "bold");
    doc.text("Paciente:", 16, 38);
    doc.setFont("helvetica", "normal");
    doc.text(`${CONFIG.PACIENTE || "No especificado"}`, 44, 38);
    
    doc.setFont("helvetica", "bold");
    doc.text("Doctor:", 16, 46);
    doc.setFont("helvetica", "normal");
    doc.text(`${CONFIG.DOCTOR || "No especificado"}`, 44, 46);
    
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text(`Reporte: ${nombreMes} de ${anioSeleccionado}`, 16, 60);
    
     let y = 68;

    const inicioX = 16;
    const anchoFecha = 22;
    const anchoCol = 22;
    const altoFila = 10;
   
    // Encabezado de dos niveles, con relleno y texto en cada celda.
    function dibujarEncabezadoTabla(posY) {
        const celda = (x, yy, ancho, alto, texto, color) => {
            doc.setFillColor(...color);
            doc.setDrawColor(255, 255, 255);
            doc.rect(x, yy, ancho, alto, "FD");
            doc.setTextColor(255, 255, 255);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8);
            doc.text(texto, x + ancho / 2, yy + alto / 2 + 2.5, { align: "center" });
        };
        celda(16, posY, 22, 20, "Fecha", [30, 58, 95]);
        ["Mañana", "Tarde", "Noche"].forEach((turno, i) => {
            const x = 38 + i * 66;
            celda(x, posY, 66, 10, turno, [30, 58, 95]);
            ["Sistólica", "Diastólica", "Pulso"].forEach((campo, j) => {
                celda(x + j * 22, posY + 10, 22, 10, campo, [45, 75, 115]);
            });
        });
        doc.setTextColor(0, 0, 0);
        doc.setDrawColor(0, 0, 0);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        return posY + 20;
    }

    y = dibujarEncabezadoTabla(y);

    doc.setFontSize(9);


    for (let dia = 1; dia <= ultimoDia; dia++) {
        if (y + altoFila > 190) {
            doc.addPage();
            y = dibujarEncabezadoTabla(20);
        }
        
        const fechaStr = `${anioSeleccionado}-${String(mesSeleccionado).padStart(2,'0')}-${String(dia).padStart(2,'0')}`;
        const datos = datosPorFecha[fechaStr] || { 
            Mañana: { sistolica: '', diastolica: '', pulso: '' }, 
            Tarde: { sistolica: '', diastolica: '', pulso: '' }, 
            Noche: { sistolica: '', diastolica: '', pulso: '' } 
        };
        const fechaMostrar = `${String(dia).padStart(2,'0')}/${String(mesSeleccionado).padStart(2,'0')}/${anioSeleccionado}`;
        
        doc.setDrawColor(50, 50, 50);
        doc.setTextColor(0, 0, 0);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.rect(16, y, anchoFecha, altoFila);
        doc.text(fechaMostrar, 18, y + 7);
        const valores = ["Mañana", "Tarde", "Noche"].flatMap(turno => [
            [datos[turno].sistolica, "sistolica"],
            [datos[turno].diastolica, "diastolica"],
            [datos[turno].pulso, "pulsaciones"]
        ]);
        valores.forEach(([valor, indicador], i) => {
            const x = 38 + i * anchoCol;
            const limite = LIMITES?.[indicador];
            const numero = Number(valor);
            const valido = valor !== "" && valor !== null && valor !== undefined && Number.isFinite(numero);
            const alto = valido && limite && numero > limite.alto;
            const bajo = valido && limite && numero < limite.bajo;
            if (alto) doc.setFillColor(255, 215, 215);
            else if (bajo) doc.setFillColor(255, 244, 175);
            else doc.setFillColor(255, 255, 255);
            doc.rect(x, y, anchoCol, altoFila, "FD");
            doc.setTextColor(alto ? 170 : 0, 0, 0);
            doc.setFont("helvetica", alto || bajo ? "bold" : "normal");
            if (valido) doc.text(String(valor), x + anchoCol / 2, y + 7, { align: "center" });
        });
        doc.setTextColor(0, 0, 0);

        y += altoFila;
    }

    // Resumen: conteo por turno sin eliminar registros con valores repetidos.
    const conteosTurno = { "Mañana": 0, "Tarde": 0, "Noche": 0 };
    registrosMes.forEach(r => {
        const turno = String(r.turno || "").normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "").toLowerCase();
        if (turno === "manana") conteosTurno["Mañana"]++;
        else if (turno === "tarde") conteosTurno["Tarde"]++;
        else if (turno === "noche") conteosTurno["Noche"]++;
    });
    if (y + 47 > 200) {
        doc.addPage();
        y = 20;
    }
    y += 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 95);
    doc.text(`RESUMEN MENSUAL  |  Días Registrados: ${registrosMes.length}`, 16, y + 5);
    y += 9;

    const filasResumen = [
        { titulo: "Lecturas", tipo: "conteo", fondo: [220, 233, 248] },
        { titulo: "Promedios", tipo: "prom", fondo: [234, 242, 251] },
        { titulo: "Máximos", tipo: "max", fondo: [226, 234, 243] },
        { titulo: "Mínimos", tipo: "min", fondo: [234, 242, 251] }
    ];
    filasResumen.forEach(fila => {
        doc.setDrawColor(70, 90, 110);
        doc.setLineWidth(0.2);
        doc.setFillColor(205, 224, 246);
        doc.rect(16, y, 22, 10, "FD");
        doc.setTextColor(20, 42, 70);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.text(fila.titulo, 18, y + 6);
        for (let columna = 0; columna < 9; columna++) {
            const x = 38 + columna * 22;
            doc.setFillColor(...fila.fondo);
            doc.rect(x, y, 22, 10, "FD");
            let valor;
            if (fila.tipo === "conteo") {
                valor = conteosTurno[["Mañana", "Tarde", "Noche"][Math.floor(columna / 3)]];
            } else {
                const estadistica = [statsSis, statsDia, statsPul][columna % 3];
                valor = registrosMes.length ? estadistica[fila.tipo] : "-";
            }
            doc.setTextColor(20, 42, 70);
            doc.text(String(valor), x + 11, y + 6, { align: "center" });
        }
        y += 10;
    });

    doc.save(`reporte-${nombreMes}-${anioSeleccionado}.pdf`);


}

function obtenerColorMedicion(valor, limites, colorNormal = "#22c55e") {

    if (valor === null || valor === undefined || valor === "" ||
        !Number.isFinite(Number(valor))) {
        return "transparent";
    }

    if (!limites) return "#94a3b8"; // Sin límites: color neutro

    if (Number(valor) > limites.alto) {
        return "#ef4444"; // Rojo
    }

    if (Number(valor) < limites.bajo) {
        return "#facc15"; // Amarillo
    }

    return colorNormal; // Color normal del indicador
}