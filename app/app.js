// ==========================================================
// CONTROL DE PRESIÓN ARTERIAL - CARDIO CONTROL v2
// Archivo: app.js
// ==========================================================

let CONFIG = { PACIENTE: "", DOCTOR: "", EDAD: null, PESO: null, ESTATURA: null };
const RUTA_LIMITES          = "assets/js/limites.json";
const RUTA_DATOS_FIJOS = "assets/js/datos_fijos.json";
const RUTA_ENFERMEDADES = "assets/js/enfermedades_previas.json";
const RUTA_LOGO_BASE64            = "assets/images/logo_base64.txt";

let LIMITES = null;
let LOGO_BASE64 = null;
let registros = [];
let registrosFirestoreListos = false;
let registrosLocalesPendientes = [];
let configuracionLocalPendiente = null;
let configuracionFirestoreExiste = false;
let configuracionFirestoreLista = false;
let enfermedadesPrevias = [];
let listaEnfermedades = [];
let enfermedadesFirestoreLista = false;
let graficoPresion, graficoPulso;
const { jsPDF } = window.jspdf;
let eventosAsignados = false;

// ==========================================================
// FIREBASE
// ==========================================================

let db = null;
let auth = null;
let detenerEscuchaRegistros = null;
let detenerEscuchaConfig = null;
let detenerEscuchaEnfermedades = null;
const FIREBASE_CONFIGURACION = {
  apiKey: "AIzaSyBmzYPFA3eveQlCndfelxAt412eX0cbxOg",
  authDomain: "cardioolguita.firebaseapp.com",
  projectId: "cardioolguita",
  storageBucket: "cardioolguita.firebasestorage.app",
  messagingSenderId: "612909093933",
  appId: "1:612909093933:web:847c2e410dca1a61a654a4"
};

try {
   const app = firebase.initializeApp(FIREBASE_CONFIGURACION);
   auth = firebase.auth(app);
   db = firebase.firestore(app);
} catch (error) {
   console.error("No se pudo inicializar Firebase:", error);
}

async function cargarDatosFijosJSON() {
    try {
        const respuesta = await fetch(RUTA_DATOS_FIJOS, { cache: "no-store" });
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const datos = await respuesta.json();
        const config = Array.isArray(datos.config) ? datos.config[0] : null;
        if (!config) return;
        CONFIG.PACIENTE = config.paciente || CONFIG.PACIENTE;
        CONFIG.DOCTOR = config.doctor || CONFIG.DOCTOR;
        CONFIG.EDAD = config.edad ?? null;
        CONFIG.PESO = config.peso ?? null;
        CONFIG.ESTATURA = config.estatura ?? null;
        actualizarCamposEncabezado();
    } catch (error) {
        console.warn("No se pudieron cargar los datos fijos:", error);
    }
}

async function cargarListaEnfermedades() {
    try {
        const respuesta = await fetch(RUTA_ENFERMEDADES, { cache: "no-store" });
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const datos = await respuesta.json();
        listaEnfermedades = Array.isArray(datos.enfermedades) ? datos.enfermedades : [];
    } catch (error) {
        listaEnfermedades = ["Diabetes", "Cardiopatías", "Hipertensión", "Otro"];
        console.warn("No se pudo cargar la lista de enfermedades:", error);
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
    mostrarFechaHoy();
    establecerFechaBaseCalculo();
    establecerPeriodoReporteMensual();
    establecerLimitesFecha();
    await cargarLimitesJSON();
    await cargarDatosFijosJSON();
    await cargarListaEnfermedades();
    await cargarLogoBase64();

    leerRegistrosLocalesPendientes();
    document.getElementById("btnIniciarGoogle").addEventListener("click", iniciarSesionGoogle);
    document.getElementById("formIniciarCorreo").addEventListener("submit", iniciarSesionCorreo);
    document.getElementById("btnRestablecerContrasena").addEventListener("click", restablecerContrasena);
    document.getElementById("btnVerificarCorreo").addEventListener("click", enviarVerificacionCorreo);
    document.getElementById("btnSalirAcceso").addEventListener("click", cerrarSesion);

    if (!auth || !db) {
        mostrarMensajeAcceso("No fue posible conectar con Firebase. Recarga la página o intenta más tarde.");
        return;
    }

    auth.onAuthStateChanged(async user => {
        detenerEscuchaDatosAutorizados();
        document.getElementById("appContent").hidden = true;
        document.getElementById("acceso").hidden = false;

        if (!user) {
            mostrarMensajeAcceso("Inicia sesión con una cuenta autorizada para consultar los datos.");
            document.getElementById("btnSalirAcceso").hidden = true;
            document.getElementById("btnVerificarCorreo").hidden = true;
            return;
        }

        if (!user.emailVerified) {
            mostrarMensajeAcceso("Verifica tu correo electrónico para poder consultar los datos.");
            document.getElementById("btnSalirAcceso").hidden = false;
            document.getElementById("btnVerificarCorreo").hidden = false;
            return;
        }

        let autorizado = false;
        try {
            if (user.email) {
                const autorizacion = await db.collection("usuariosAutorizados")
                    .doc(user.email)
                    .get();
                autorizado = autorizacion.exists &&
                    autorizacion.data().activo === true;
            }
            if (auth.currentUser?.uid !== user.uid) return;
        } catch (error) {
            if (auth.currentUser?.uid !== user.uid) return;
            mostrarMensajeAcceso(`No se pudo verificar el acceso: ${error.message}`);
            document.getElementById("btnSalirAcceso").hidden = false;
            document.getElementById("btnVerificarCorreo").hidden = true;
            return;
        }

        if (!autorizado) {
            mostrarMensajeAcceso(`La cuenta ${user.email || ""} no tiene acceso a estos datos.`);
            document.getElementById("btnSalirAcceso").hidden = false;
            document.getElementById("btnVerificarCorreo").hidden = true;
            return;
        }

        document.getElementById("acceso").hidden = true;
        document.getElementById("appContent").hidden = false;
        document.getElementById("btnSalirAcceso").hidden = true;
        document.getElementById("btnVerificarCorreo").hidden = true;
        document.getElementById("estadoApp").textContent = `Sesión iniciada: ${user.email}`;

        escucharDatosFijosFirestore();
        escucharEnfermedadesPreviasFirestore();
        asignarEventos();
        escucharRegistrosEnTiempoReal();
    });
});

function detenerEscuchaDatosAutorizados() {
    if (detenerEscuchaRegistros) detenerEscuchaRegistros();
    if (detenerEscuchaConfig) detenerEscuchaConfig();
    if (detenerEscuchaEnfermedades) detenerEscuchaEnfermedades();
    detenerEscuchaRegistros = null;
    detenerEscuchaConfig = null;
    detenerEscuchaEnfermedades = null;
    enfermedadesFirestoreLista = false;
    enfermedadesPrevias = [];
    registrosFirestoreListos = false;
    registros = [];
}

function mostrarMensajeAcceso(mensaje) {
    document.getElementById("mensajeAcceso").textContent = mensaje;
}

async function iniciarSesionGoogle() {
    try {
        const proveedor = new firebase.auth.GoogleAuthProvider();
        await auth.signInWithPopup(proveedor);
    } catch (error) {
        mostrarMensajeAcceso(`No se pudo iniciar sesión: ${error.message}`);
    }
}

async function iniciarSesionCorreo(event) {
    event.preventDefault();
    const correo = document.getElementById("correoAcceso").value.trim();
    const contrasena = document.getElementById("contrasenaAcceso").value;

    try {
        await auth.signInWithEmailAndPassword(correo, contrasena);
    } catch (error) {
        mostrarMensajeAcceso(`No se pudo iniciar sesión: ${error.message}`);
    }
}

async function restablecerContrasena() {
    const correo = document.getElementById("correoAcceso").value.trim();
    if (!correo) {
        mostrarMensajeAcceso("Escribe tu correo para recibir instrucciones de recuperación.");
        document.getElementById("correoAcceso").focus();
        return;
    }

    try {
        await auth.sendPasswordResetEmail(correo);
        mostrarMensajeAcceso("Si existe una cuenta con ese correo, recibirás instrucciones para restablecer la contraseña.");
    } catch (error) {
        if (error.code === "auth/user-not-found") {
            mostrarMensajeAcceso("Si existe una cuenta con ese correo, recibirás instrucciones para restablecer la contraseña.");
            return;
        }
        mostrarMensajeAcceso(`No se pudo enviar el correo de recuperación: ${error.message}`);
    }
}

async function enviarVerificacionCorreo() {
    const user = auth.currentUser;
    if (!user || user.emailVerified) {
        mostrarMensajeAcceso("Inicia sesión con la cuenta de correo que necesitas verificar.");
        return;
    }

    try {
        await user.sendEmailVerification();
        mostrarMensajeAcceso("Enviamos un correo de verificación. Confirma tu dirección y luego vuelve a iniciar sesión.");
    } catch (error) {
        mostrarMensajeAcceso(`No se pudo enviar el correo de verificación: ${error.message}`);
    }
}

async function cerrarSesion() {
    try {
        await auth.signOut();
    } catch (error) {
        document.getElementById("estadoApp").textContent = `No se pudo cerrar sesión: ${error.message}`;
    }
}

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

function escucharDatosFijosFirestore() {
    if (detenerEscuchaConfig) detenerEscuchaConfig();
    detenerEscuchaConfig = db.collection("configuracion").doc("principal").onSnapshot(snapshot => {
        configuracionFirestoreExiste = snapshot.exists;
        configuracionFirestoreLista = true;
        const datos = snapshot.data() || configuracionLocalPendiente || {
            paciente: CONFIG.PACIENTE,
            doctor: CONFIG.DOCTOR,
            edad: CONFIG.EDAD,
            peso: CONFIG.PESO,
            estatura: CONFIG.ESTATURA
        };
        CONFIG.PACIENTE = datos.paciente || "";
        CONFIG.DOCTOR = datos.doctor || "";
        CONFIG.EDAD = datos.edad ?? null;
        CONFIG.PESO = datos.peso ?? null;
        CONFIG.ESTATURA = datos.estatura ?? null;
        actualizarCamposEncabezado();
    }, error => {
        mostrarEstadoApp(`No se pudo cargar la configuración compartida: ${error.message}`);
    });
}

function mostrarEstadoApp(mensaje) {
    document.getElementById("estadoApp").textContent = mensaje;
}

function actualizarDatosFijos() {
    if (!configuracionFirestoreLista) {
        alert("Espera a que termine la sincronización con Firebase antes de guardar la configuración.");
        return;
    }

    const nuevoPaciente = document.getElementById("entradaPaciente").value.trim();
    const nuevoDoctor = document.getElementById("entradaDoctor").value.trim();
    const nuevaEdad = document.getElementById("entradaEdad").value;
    const nuevoPeso = document.getElementById("entradaPeso").value;
    const nuevaEstatura = document.getElementById("entradaEstatura").value;

    if (!nuevoPaciente) {
        alert("El nombre del paciente no puede estar vacío");
        return;
    }

    const edad = nuevaEdad === "" ? null : Number(nuevaEdad);
    const peso = nuevoPeso === "" ? null : Number(nuevoPeso);
    const estatura = nuevaEstatura === "" ? null : Number(nuevaEstatura);
    if (edad !== null && (!Number.isInteger(edad) || edad < 0 || edad > 120)) {
        alert("La edad debe estar entre 0 y 120 años.");
        return;
    }
    if (peso !== null && (!Number.isFinite(peso) || peso < 1 || peso > 500)) {
        alert("El peso debe estar entre 1 y 500 kg.");
        return;
    }
    if (estatura !== null && (!Number.isFinite(estatura) || estatura < 30 || estatura > 250)) {
        alert("La estatura debe estar entre 30 y 250 cm.");
        return;
    }

    db.collection("configuracion").doc("principal").set({
        paciente: nuevoPaciente,
        doctor: nuevoDoctor,
        edad,
        peso,
        estatura
    }).then(() => {
        configuracionFirestoreExiste = true;
        configuracionLocalPendiente = null;
        mostrarEstadoApp("Configuración compartida actualizada.");
    }).catch(error => {
        const permisos = error.code === "permission-denied";
        alert(permisos
            ? "No se pudo guardar la configuración: las reglas actuales de Firestore no permiten actualizar este documento. Publica las reglas de firestore.rules en Firebase."
            : `No se pudo guardar la configuración: ${error.message}`);
    });
}

function leerRegistrosLocalesPendientes() {
    try {
        const datos = JSON.parse(localStorage.getItem("cardioRegistros") || "[]");
        registrosLocalesPendientes = Array.isArray(datos) ? datos : [];
    } catch (error) {
        registrosLocalesPendientes = [];
        console.error("No se pudieron leer los registros locales para migrarlos:", error);
    }

    try {
        const configuracion = JSON.parse(localStorage.getItem("cardioConfig") || "null");
        if (configuracion && typeof configuracion.paciente === "string" &&
            typeof configuracion.doctor === "string") {
            configuracionLocalPendiente = configuracion;
        }
    } catch (error) {
        console.error("No se pudo leer la configuración local para migrarla:", error);
    }
}

function actualizarCamposEncabezado() {
    const paciente = document.getElementById("entradaPaciente");
    const doctor = document.getElementById("entradaDoctor");
    const edad = document.getElementById("entradaEdad");
    const peso = document.getElementById("entradaPeso");
    const estatura = document.getElementById("entradaEstatura");
    if (paciente) paciente.value = CONFIG.PACIENTE;
    if (doctor) doctor.value = CONFIG.DOCTOR;
    if (edad) edad.value = CONFIG.EDAD ?? "";
    if (peso) peso.value = CONFIG.PESO ?? "";
    if (estatura) estatura.value = CONFIG.ESTATURA ?? "";
    calcularMostrarIMC();
}

function calcularIMC(peso, estatura) {
    const pesoNumero = Number(peso);
    const estaturaNumero = Number(estatura);
    if (!pesoNumero || !estaturaNumero) return null;
    const metros = estaturaNumero / 100;
    if (metros <= 0) return null;
    return pesoNumero / (metros * metros);
}

function calcularMostrarIMC() {
    const peso = document.getElementById("entradaPeso")?.value;
    const estatura = document.getElementById("entradaEstatura")?.value;
    const salida = document.getElementById("salidaIMC");
    if (!salida) return;
    const imc = calcularIMC(peso, estatura);
    salida.textContent = imc === null ? "-" : `${imc.toFixed(1)} kg/m²`;
}

function escucharEnfermedadesPreviasFirestore() {
    if (detenerEscuchaEnfermedades) detenerEscuchaEnfermedades();
    detenerEscuchaEnfermedades = db.collection("enfermedadesPrevias").doc("principal").onSnapshot(snapshot => {
        const datos = snapshot.data() || {};
        enfermedadesFirestoreLista = true;
        enfermedadesPrevias = Array.isArray(datos.enfermedades) ? datos.enfermedades : [];
        const otras = typeof datos.otras === "string" ? datos.otras : "";
        const otrasTiempo = typeof datos.otrasTiempo === "string" ? datos.otrasTiempo : "";
        const otrasCampo = document.getElementById("otrasEnfermedades");
        if (otrasCampo) otrasCampo.value = otras;
        const otrasTiempoCampo = document.getElementById("otrasEnfermedadesTiempo");
        if (otrasTiempoCampo) otrasTiempoCampo.value = otrasTiempo;
    }, error => {
        enfermedadesFirestoreLista = false;
        mostrarEstadoApp(`No se pudieron cargar las enfermedades previas: ${error.message}`);
    });
}

function abrirEnfermedadesPrevias() {
    const dialogo = document.getElementById("dialogoEnfermedades");
    const cuerpo = document.getElementById("cuerpoEnfermedades");
    if (!dialogo || !cuerpo) return;

    const escaparHTML = valor => String(valor)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    const seleccionadas = new Map(
        enfermedadesPrevias.map(item => [String(item.enfermedad || ""), item])
    );
    cuerpo.innerHTML = "";
    listaEnfermedades.filter(nombre => nombre !== "Otro").forEach(nombre => {
        const seleccion = seleccionadas.get(nombre);
        const fila = document.createElement("tr");
        fila.innerHTML = `
            <td>${escaparHTML(nombre)}</td>
            <td><input type="checkbox" class="check-enfermedad" data-enfermedad="${escaparHTML(nombre)}" ${seleccion ? "checked" : ""}></td>
            <td><input type="text" class="tiempo-enfermedad" data-enfermedad="${escaparHTML(nombre)}" maxlength="100" value="${seleccion?.tiempo ? escaparHTML(seleccion.tiempo) : ""}" placeholder="Ej. 5 años"></td>
        `;
        cuerpo.appendChild(fila);
    });

    if (typeof dialogo.showModal === "function") dialogo.showModal();
    else dialogo.setAttribute("open", "");
}

function cerrarEnfermedadesPrevias() {
    const dialogo = document.getElementById("dialogoEnfermedades");
    if (dialogo?.close) dialogo.close();
    else dialogo?.removeAttribute("open");
}

async function guardarEnfermedadesPrevias(event) {
    event.preventDefault();
    if (!enfermedadesFirestoreLista) {
        alert("Espera a que termine la sincronización de enfermedades antes de guardar.");
        return;
    }

    const enfermedades = [];
    let tiempoPendiente = false;
    document.querySelectorAll(".check-enfermedad").forEach(checkbox => {
        if (!checkbox.checked) return;
        const nombre = checkbox.dataset.enfermedad;
        const tiempo = document.querySelector(`.tiempo-enfermedad[data-enfermedad="${nombre}"]`)?.value.trim() || "";
        if (!tiempo) tiempoPendiente = true;
        enfermedades.push({ enfermedad: nombre, tiempo });
    });
    if (tiempoPendiente) {
        alert("Indica el tiempo desde el diagnóstico de cada enfermedad seleccionada.");
        return;
    }
    const otras = document.getElementById("otrasEnfermedades")?.value.trim() || "";
    const otrasTiempo = document.getElementById("otrasEnfermedadesTiempo")?.value.trim() || "";
    if (otras && !otrasTiempo) {
        alert("Indica el tiempo desde el diagnóstico de los otros diagnósticos.");
        return;
    }

    try {
        await db.collection("enfermedadesPrevias").doc("principal").set({
            enfermedades,
            otras,
            otrasTiempo
        });
        enfermedadesPrevias = enfermedades;
        cerrarEnfermedadesPrevias();
        mostrarEstadoApp("Enfermedades previas guardadas y sincronizadas.");
    } catch (error) {
        const permisos = error.code === "permission-denied";
        alert(permisos
            ? "No se pudieron guardar las enfermedades previas: las reglas actuales de Firestore no permiten actualizar este documento. Publica las reglas de firestore.rules en Firebase."
            : `No se pudieron guardar las enfermedades previas: ${error.message}`);
    }
}

// ===================== EVENTOS =====================
function asignarEventos() {
    if (eventosAsignados) return;
    const form = document.getElementById("formRegistro");
    const btnCancelar = document.getElementById("btnCancelar");
    const btnPDF = document.getElementById("btnGenerarPDF");
    const btnPDFMensual = document.getElementById("btnGenerarPDFMensual");
    const btnActualizar = document.getElementById("btnActualizarDatos");
    const btnImportar = document.getElementById("btnImportar");
    const btnExportar = document.getElementById("btnExportar");
    const btnMigrarLocal = document.getElementById("btnMigrarLocal");
    const btnCerrarSesion = document.getElementById("btnCerrarSesion");
    const btnEnfermedades = document.getElementById("btnEnfermedadesPrevias");
    const btnCancelarEnfermedades = document.getElementById("btnCancelarEnfermedades");
    const btnReporteEnfermedades = document.getElementById("btnReporteEnfermedades");
    const formEnfermedades = document.getElementById("formEnfermedades");
    const fechaBaseCalculo = document.getElementById("fechaBaseCalculo");
    const peso = document.getElementById("entradaPeso");
    const estatura = document.getElementById("entradaEstatura");
    
    if (form) form.addEventListener("submit", guardarRegistro);
    if (btnCancelar) btnCancelar.addEventListener("click", limpiarFormulario);
    if (btnPDF) btnPDF.addEventListener("click", () => {
        generarPDF().catch(error => {
            console.error("No se pudo emitir el reporte semanal:", error);
            alert(`No se pudo emitir el reporte de presión arterial: ${error.message}`);
        });
    });
    if (btnPDFMensual) btnPDFMensual.addEventListener("click", () => {
        generarPDFMensual().catch(error => {
            console.error("No se pudo emitir el reporte mensual:", error);
            alert(`No se pudo emitir el reporte mensual: ${error.message}`);
        });
    });
    if (fechaBaseCalculo) fechaBaseCalculo.addEventListener("input", actualizarDashboard);
    if (btnActualizar) btnActualizar.addEventListener("click", actualizarDatosFijos);
    if (btnImportar) btnImportar.addEventListener("click", importarJSON);
    if (btnExportar) btnExportar.addEventListener("click", descargarRespaldo);
    if (btnMigrarLocal) btnMigrarLocal.addEventListener("click", migrarRegistrosLocales);
    if (btnCerrarSesion) btnCerrarSesion.addEventListener("click", cerrarSesion);
    if (btnEnfermedades) btnEnfermedades.addEventListener("click", abrirEnfermedadesPrevias);
    if (btnCancelarEnfermedades) btnCancelarEnfermedades.addEventListener("click", cerrarEnfermedadesPrevias);
    if (btnReporteEnfermedades) btnReporteEnfermedades.addEventListener("click", () => {
        try {
            generarReporteEnfermedadesPrevias();
        } catch (error) {
            console.error("No se pudo emitir el reporte de enfermedades previas:", error);
            alert(`No se pudo emitir el reporte de enfermedades previas: ${error.message}`);
        }
    });
    if (formEnfermedades) formEnfermedades.addEventListener("submit", guardarEnfermedadesPrevias);
    if (peso) peso.addEventListener("input", calcularMostrarIMC);
    if (estatura) estatura.addEventListener("input", calcularMostrarIMC);
    eventosAsignados = true;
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
async function guardarRegistro(e) {
    e.preventDefault();
    if (!registrosFirestoreListos) {
        alert("Espera a que termine la sincronización con Firebase antes de guardar.");
        return;
    }
    const datos = validarCampos();
    if (!datos) return;
    
    const duplicado = registros.some(r => r.fecha === datos.fecha && r.turno === datos.turno);
    if (duplicado) {
        alert("Ya existe un registro para esta fecha y turno");
        return;
    }

    try {
        await guardarRegistrosFirestore([datos]);
        limpiarFormulario();
        mostrarEstadoApp("Registro guardado y sincronizado.");
    } catch (error) {
        alert(`No se pudo guardar el registro en Firebase: ${error.message}`);
    }
}

// ===================== FIREBASE ESCUCHA =====================
function escucharRegistrosEnTiempoReal() {
    if (detenerEscuchaRegistros) detenerEscuchaRegistros();
    detenerEscuchaRegistros = db.collection("registros").orderBy("fecha", "desc").onSnapshot(snapshot => {
        registros = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        registrosFirestoreListos = true;
        actualizarDashboard();
    }, error => {
        mostrarEstadoApp(`No se pudieron sincronizar los registros: ${error.message}`);
    });
}

function claveRegistro(registro) {
    return `${registro.fecha}_${registro.turno}`;
}

function idRegistro(registro) {
    return claveRegistro(registro).replace(/[^a-zA-Z0-9_-]/g, "_");
}

function normalizarRegistro(item) {
    if (!item || typeof item !== "object") return null;
    const fecha = String(item.fecha || "");
    const turnoNormalizado = String(item.turno || "").normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const turno = turnoNormalizado === "manana" ? "Manana" :
        turnoNormalizado === "tarde" ? "Tarde" :
        turnoNormalizado === "noche" ? "Noche" : null;
    const sistolica = Number(item.sistolica);
    const diastolica = Number(item.diastolica);
    const pulso = Number(item.pulso);

    const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
        !Number.isNaN(Date.parse(`${fecha}T00:00:00Z`)) &&
        new Date(`${fecha}T00:00:00Z`).toISOString().slice(0, 10) === fecha;
    if (!fechaValida || !turno ||
        !Number.isInteger(sistolica) || sistolica < 60 || sistolica > 250 ||
        !Number.isInteger(diastolica) || diastolica < 30 || diastolica > 150 ||
        !Number.isInteger(pulso) || pulso < 30 || pulso > 220) {
        return null;
    }

    return { fecha, turno, sistolica, diastolica, pulso };
}

async function guardarRegistrosFirestore(nuevosRegistros) {
    for (let inicio = 0; inicio < nuevosRegistros.length; inicio += 450) {
        const lote = nuevosRegistros.slice(inicio, inicio + 450);
        await db.runTransaction(async transaccion => {
            const referencias = lote.map(registro => db.collection("registros").doc(idRegistro(registro)));
            const documentos = await Promise.all(referencias.map(referencia => transaccion.get(referencia)));
            documentos.forEach((documento, indice) => {
                if (!documento.exists) {
                    transaccion.set(referencias[indice], {
                        ...lote[indice],
                        fechaSubida: firebase.firestore.FieldValue.serverTimestamp()
                    });
                }
            });
        });
    }
}

function limpiarFormulario() {
    const form = document.getElementById("formRegistro");
    if (form) form.reset();
    establecerLimitesFecha();
}

// ===================== RESPALDO Y MIGRACION =====================
function descargarRespaldo() {
    if (!registrosFirestoreListos) {
        alert("Espera a que termine la sincronización con Firebase antes de descargar un respaldo.");
        return;
    }
    const contenido = JSON.stringify(registros.map(({ fecha, turno, sistolica, diastolica, pulso }) => ({
        fecha, turno, sistolica, diastolica, pulso
    })), null, 2);
    descargarArchivo(contenido, "cardio-respaldo.json");
}

function descargarArchivo(contenido, nombre) {
    const blob = new Blob([contenido], { type: "application/json; charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombre;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(url);
}

async function importarRegistros(datosImportados) {
    if (!registrosFirestoreListos) {
        throw new Error("Espera a que termine la sincronización con Firebase antes de importar.");
    }
    if (!Array.isArray(datosImportados)) throw new Error("El respaldo debe contener un arreglo de registros.");
    const existentes = new Set(registros.map(claveRegistro));
    const nuevos = [];
    let omitidos = 0;

    datosImportados.forEach(item => {
        const registro = normalizarRegistro(item);
        if (!registro || existentes.has(claveRegistro(registro))) {
            omitidos++;
            return;
        }
        existentes.add(claveRegistro(registro));
        nuevos.push(registro);
    });

    for (let inicio = 0; inicio < nuevos.length; inicio += 450) {
        await guardarRegistrosFirestore(nuevos.slice(inicio, inicio + 450));
    }
    return { nuevos: nuevos.length, omitidos };
}

async function migrarRegistrosLocales() {
    if (!configuracionFirestoreLista || !registrosFirestoreListos) {
        alert("Espera a que termine la sincronización con Firebase antes de migrar datos.");
        return;
    }
    if (!registrosLocalesPendientes.length && !configuracionLocalPendiente) {
        alert("No hay datos locales pendientes de migración en este navegador.");
        return;
    }
    if (!confirm(`Se revisarán ${registrosLocalesPendientes.length} registros y la configuración local de este navegador. Los datos existentes en Firebase se conservarán. ¿Continuar?`)) {
        return;
    }

    try {
        const resultado = registrosLocalesPendientes.length
            ? await importarRegistros(registrosLocalesPendientes)
            : { nuevos: 0, omitidos: 0 };
        if (configuracionLocalPendiente && !configuracionFirestoreExiste) {
            await db.collection("configuracion").doc("principal").set(configuracionLocalPendiente);
            configuracionFirestoreExiste = true;
        }
        registrosLocalesPendientes = [];
        configuracionLocalPendiente = null;
        localStorage.removeItem("cardioRegistros");
        localStorage.removeItem("cardioConfig");
        mostrarEstadoApp("Migración local terminada.");
        alert(`Migración completada: ${resultado.nuevos} registros nuevos, ${resultado.omitidos} omitidos o inválidos.`);
    } catch (error) {
        alert(`No se pudieron migrar los datos locales: ${error.message}`);
    }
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
    lector.onload = async function(e) {
        try {
            const resultado = await importarRegistros(JSON.parse(e.target.result));
            alert(`Importación completada:\n${resultado.nuevos} registros nuevos\n${resultado.omitidos} omitidos o inválidos`);
        } catch (err) {
            alert(`Error al importar el respaldo: ${err.message}`);
        }
    };
    lector.readAsText(archivo, "utf-8");
}

// ===================== RENDERIZAR TABLA (ÚLTIMOS 7 DÍAS) =====================
function calcularPAM(sistolica, diastolica) {
    const pas = Number(sistolica);
    const pad = Number(diastolica);
    if (!Number.isFinite(pas) || !Number.isFinite(pad)) return null;
    return (pas + 2 * pad) / 3;
}

function fechaLocalISO(fecha = new Date()) {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, "0");
    const dia = String(fecha.getDate()).padStart(2, "0");
    return `${anio}-${mes}-${dia}`;
}

function establecerFechaBaseCalculo() {
    const campo = document.getElementById("fechaBaseCalculo");
    if (campo && !campo.value) campo.value = fechaLocalISO();
}

function establecerPeriodoReporteMensual() {
    const hoy = new Date();
    const mes = document.getElementById("reporteMes");
    const anio = document.getElementById("reporteAnio");
    if (mes) mes.value = String(hoy.getMonth() + 1);
    if (anio) anio.value = String(hoy.getFullYear());
}

function desplazarFecha(fechaISO, dias) {
    const [anio, mes, dia] = fechaISO.split("-").map(Number);
    const fecha = new Date(anio, mes - 1, dia);
    fecha.setDate(fecha.getDate() + dias);
    return fechaLocalISO(fecha);
}

function obtenerFechaBaseCalculo() {
    return document.getElementById("fechaBaseCalculo")?.value || fechaLocalISO();
}

function obtenerRegistrosSemana() {
    const fechaBase = obtenerFechaBaseCalculo();
    const fechaInicio = desplazarFecha(fechaBase, -6);
    return registros.filter(registro =>
        registro.fecha >= fechaInicio && registro.fecha <= fechaBase
    );
}

function actualizarDashboard() {
    const registrosSemana = obtenerRegistrosSemana();
    const sinDatos = registrosSemana.length === 0;
    document.getElementById("mensajeDashboard").hidden = !sinDatos;
    document.getElementById("dashboardGraficos").hidden = sinDatos;
    document.getElementById("estadisticasSemana").hidden = sinDatos;
    document.getElementById("consultaRegistros").hidden = sinDatos;

    renderizarTabla(registrosSemana);
    calcularEstadisticasSemana(registrosSemana);
    dibujarGraficos(registrosSemana);
}

function renderizarTabla(registrosSemana) {
    const cuerpo = document.getElementById("cuerpoTabla");
    if (!cuerpo) return;
    cuerpo.innerHTML = "";

    const ordenados = [...registrosSemana].sort((a, b) => {
        const fechaDiff = a.fecha.localeCompare(b.fecha);
        if (fechaDiff !== 0) return fechaDiff;
        const ordenTurno = { manana: 1, tarde: 2, noche: 3 };
        const turnoA = a.turno.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const turnoB = b.turno.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        return (ordenTurno[turnoA] || 0) - (ordenTurno[turnoB] || 0);
    });

    ordenados.forEach(reg => {
        const fila = document.createElement("tr");
        const pam = calcularPAM(reg.sistolica, reg.diastolica);
        [reg.fecha, reg.turno, reg.sistolica, reg.diastolica,
            pam === null ? "-" : pam.toFixed(1), reg.pulso].forEach(valor => {
            const celda = document.createElement("td");
            celda.textContent = String(valor);
            fila.appendChild(celda);
        });
        const celdaAccion = document.createElement("td");
        const botonEliminar = document.createElement("button");
        botonEliminar.className = "btn-eliminar";
        botonEliminar.textContent = "Eliminar";
        botonEliminar.addEventListener("click", () => window.eliminarRegistro(reg.id));
        celdaAccion.appendChild(botonEliminar);
        fila.appendChild(celdaAccion);
        cuerpo.appendChild(fila);
    });
}


window.eliminarRegistro = function(id) {
    if (!registrosFirestoreListos) {
        alert("Espera a que termine la sincronización con Firebase antes de eliminar.");
        return;
    }
    if (!confirm("¿Eliminar este registro?")) return;
    db.collection("registros").doc(String(id)).delete().then(() => {
        mostrarEstadoApp("Registro eliminado y sincronizado.");
    }).catch(error => {
        alert(`No se pudo eliminar el registro: ${error.message}`);
    });
};


// ===================== CALCULAR ESTADISTICAS =====================
function calcularEstadisticasSemana(registrosSemana) {
    if (!registrosSemana.length) {
        ["promSis", "promDia", "promPul", "maxSis", "maxDia", "maxPul",
            "minSis", "minDia", "minPul"].forEach(id => {
            document.getElementById(id).textContent = "0";
        });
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
function dibujarGraficos(registrosSemana) {
    const fechaBase = obtenerFechaBaseCalculo();
    const etiquetas = [];
    const datosSis = [];
    const datosDia = [];
    const datosPul = [];

    for (let i = 0; i < 7; i++) {
        const fechaStr = desplazarFecha(fechaBase, i - 6);
        const [anio, mes, dia] = fechaStr.split("-").map(Number);
        const fecha = new Date(anio, mes - 1, dia);
        etiquetas.push(fecha.toLocaleDateString('es-MX', { weekday: 'short' }));

        const registrosDia = registrosSemana.filter(r => r.fecha === fechaStr);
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

    if (!registrosSemana.length) {
        graficoPresion = null;
        graficoPulso = null;
        return;
    }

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

function dibujarEncabezadoReporte(doc, tituloReporte) {
    if (LOGO_BASE64) {
        try { doc.addImage(LOGO_BASE64, "JPEG", 16, 10, 35, 15); }
        catch (error) { console.warn("No se pudo insertar el logotipo:", error); }
    }

    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text("CONTROL DE PRESION ARTERIAL", 90, 20);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Fecha: ${new Date().toLocaleDateString("es-MX")}`, 230, 15);

    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("Paciente:", 16, 38);
    doc.setFont("helvetica", "normal");
    doc.text(CONFIG.PACIENTE || "No especificado", 44, 38, { maxWidth: 58 });

    doc.setFont("helvetica", "bold");
    doc.text("Doctor:", 16, 46);
    doc.setFont("helvetica", "normal");
    doc.text(CONFIG.DOCTOR || "No especificado", 44, 46, { maxWidth: 58 });

    const imc = calcularIMC(CONFIG.PESO, CONFIG.ESTATURA);
    doc.setFont("helvetica", "bold");
    doc.text("Edad:", 110, 38);
    doc.setFont("helvetica", "normal");
    doc.text(CONFIG.EDAD !== null ? `${CONFIG.EDAD} años` : "No especificada", 124, 38);
    doc.setFont("helvetica", "bold");
    doc.text("Peso:", 110, 46);
    doc.setFont("helvetica", "normal");
    doc.text(CONFIG.PESO !== null ? `${CONFIG.PESO} kg` : "No especificado", 124, 46);
    doc.setFont("helvetica", "bold");
    doc.text("Estatura:", 170, 38);
    doc.setFont("helvetica", "normal");
    doc.text(CONFIG.ESTATURA !== null ? `${CONFIG.ESTATURA} cm` : "No especificada", 190, 38);
    doc.setFont("helvetica", "bold");
    doc.text("IMC:", 170, 46);
    doc.setFont("helvetica", "normal");
    doc.text(imc === null ? "No especificado" : `${imc.toFixed(1)} kg/m2`, 190, 46);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(tituloReporte, 16, 60);
    return 68;
}

function generarReporteEnfermedadesPrevias() {
    if (!enfermedadesFirestoreLista) {
        alert("Espera a que termine la sincronización de enfermedades antes de emitir el reporte.");
        return;
    }

    const filas = enfermedadesPrevias.map(item => ({
        enfermedad: String(item.enfermedad || "Enfermedad"),
        tiempo: String(item.tiempo || "No indicado")
    }));
    const otras = document.getElementById("otrasEnfermedades")?.value.trim() || "";
    const otrasTiempo = document.getElementById("otrasEnfermedadesTiempo")?.value.trim() || "";
    if (otras) filas.push({ enfermedad: `Otros: ${otras}`, tiempo: otrasTiempo || "No indicado" });

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const anchoEnfermedad = 145;
    const anchoTiempo = 120;
    const altoPagina = doc.internal.pageSize.getHeight();
    let y = dibujarEncabezadoReporte(doc, "REPORTE DE ENFERMEDADES PREVIAS");

    const dibujarCabeceraTabla = () => {
        doc.setFillColor(30, 58, 95);
        doc.setDrawColor(255, 255, 255);
        doc.rect(16, y, anchoEnfermedad, 10, "FD");
        doc.rect(16 + anchoEnfermedad, y, anchoTiempo, 10, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.setTextColor(255, 255, 255);
        doc.text("Enfermedad o diagnóstico", 18, y + 6.5);
        doc.text("Tiempo desde el diagnóstico", 18 + anchoEnfermedad, y + 6.5);
        doc.setTextColor(0, 0, 0);
        y += 10;
    };

    dibujarCabeceraTabla();
    if (!filas.length) filas.push({ enfermedad: "Sin enfermedades previas registradas", tiempo: "-" });

    filas.forEach(fila => {
        const lineasEnfermedad = doc.splitTextToSize(fila.enfermedad, anchoEnfermedad - 6);
        const lineasTiempo = doc.splitTextToSize(fila.tiempo, anchoTiempo - 6);
        const altoFila = Math.max(10, Math.max(lineasEnfermedad.length, lineasTiempo.length) * 5 + 4);
        if (y + altoFila > altoPagina - 15) {
            doc.addPage();
            y = dibujarEncabezadoReporte(doc, "REPORTE DE ENFERMEDADES PREVIAS");
            dibujarCabeceraTabla();
        }

        doc.setDrawColor(100, 120, 140);
        doc.rect(16, y, anchoEnfermedad, altoFila);
        doc.rect(16 + anchoEnfermedad, y, anchoTiempo, altoFila);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.text(lineasEnfermedad, 19, y + 6);
        doc.text(lineasTiempo, 19 + anchoEnfermedad, y + 6);
        y += altoFila;
    });

    doc.save("reporte-enfermedades-previas.pdf");
}

async function generarPDFMensual() {
    if (!registrosFirestoreListos) {
        alert("Espera a que termine la sincronización con Firebase antes de emitir el reporte.");
        return;
    }
    const mesSeleccionado = Number(document.getElementById("reporteMes")?.value);
    const anioSeleccionado = Number(document.getElementById("reporteAnio")?.value);
    if (!Number.isInteger(mesSeleccionado) || mesSeleccionado < 1 || mesSeleccionado > 12 ||
        !Number.isInteger(anioSeleccionado) || anioSeleccionado < 1900 || anioSeleccionado > 9999) {
        alert("Selecciona un mes y un año válidos para emitir el reporte mensual.");
        return;
    }
   

   
    const nombreMes = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
    ][mesSeleccionado - 1];
    
    const prefijoMes = `${anioSeleccionado}-${String(mesSeleccionado).padStart(2, "0")}-`;
    const registrosMes = registros.filter(registro => registro.fecha.startsWith(prefijoMes));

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
    
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const tituloReporte = `Reporte: ${nombreMes} de ${anioSeleccionado}`;
    let y = dibujarEncabezadoReporte(doc, tituloReporte);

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
            ["Sistólica", "Diastólica", "Pulsaciones"].forEach((campo, j) => {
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
            y = dibujarEncabezadoReporte(doc, tituloReporte);
            y = dibujarEncabezadoTabla(y);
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
        y = dibujarEncabezadoReporte(doc, tituloReporte);
        y = dibujarEncabezadoTabla(y);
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

    escribirPieDePagina(doc);
    doc.save(`reporte-${nombreMes}-${anioSeleccionado}.pdf`);


}

function insertarGraficoPDF(doc, id, x, y, ancho, alto) {
    const canvas = document.getElementById(id);
    if (!canvas) throw new Error(`No se encontró el gráfico ${id}.`);
    const imagen = canvas.toDataURL("image/png");
    const dimensiones = doc.getImageProperties(imagen);
    const escala = Math.min(ancho / dimensiones.width, alto / dimensiones.height);
    const anchoImagen = dimensiones.width * escala;
    const altoImagen = dimensiones.height * escala;
    doc.addImage(imagen, "PNG", x + (ancho - anchoImagen) / 2,
        y + (alto - altoImagen) / 2, anchoImagen, altoImagen);
}

function escribirPieDePagina(doc) {
    const totalPaginas = doc.getNumberOfPages();
    const anchoPagina = doc.internal.pageSize.getWidth();
    const altoPagina = doc.internal.pageSize.getHeight();
    for (let pagina = 1; pagina <= totalPaginas; pagina++) {
        doc.setPage(pagina);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(80, 80, 80);
        doc.text(`Página ${pagina} de ${totalPaginas}`, anchoPagina - 16,
            altoPagina - 7, { align: "right" });
    }
}

async function generarPDF() {
    if (!registrosFirestoreListos) {
        alert("Espera a que termine la sincronización con Firebase antes de emitir el reporte.");
        return;
    }
    const registrosSemana = obtenerRegistrosSemana();
    if (!registrosSemana.length) return;

    try {
        const fechaBase = obtenerFechaBaseCalculo();
        const rangoFecha = `${desplazarFecha(fechaBase, -6)} al ${fechaBase}`;
        const tituloReporte = "REPORTE SEMANAL";
        const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
        const mediciones = [
            registrosSemana.map(registro => registro.sistolica),
            registrosSemana.map(registro => registro.diastolica),
            registrosSemana.map(registro => registro.pulso)
        ];
        const metricas = mediciones.map(valores => ({
            promedio: Math.round(valores.reduce((suma, valor) => suma + valor, 0) / valores.length),
            maximo: Math.max(...valores),
            minimo: Math.min(...valores)
        }));

        dibujarEncabezadoReporte(doc, tituloReporte);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.text(`Periodo: ${rangoFecha}`, 16, 73);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.text("Presión Arterial (Máximos Diarios)", 16, 79);
        doc.text("Pulsaciones (Máximos Diarios)", 151, 79);
        insertarGraficoPDF(doc, "graficoPresion", 16, 81, 130, 62);
        insertarGraficoPDF(doc, "graficoPulso", 151, 81, 130, 62);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(12);
        doc.setTextColor(30, 58, 95);
        doc.text("ESTADÍSTICAS DE LA SEMANA", 16, 151);
        const xInicio = 16;
        const yInicio = 155;
        const anchoEtiqueta = 45;
        const anchoColumna = 73;
        const altoFila = 8;
        const encabezados = ["", "Sistólica", "Diastólica", "Pulsaciones"];
        encabezados.forEach((texto, indice) => {
            const x = indice === 0 ? xInicio : xInicio + anchoEtiqueta + (indice - 1) * anchoColumna;
            const ancho = indice === 0 ? anchoEtiqueta : anchoColumna;
            doc.setFillColor(30, 58, 95);
            doc.setDrawColor(255, 255, 255);
            doc.rect(x, yInicio, ancho, altoFila, "FD");
            doc.setTextColor(255, 255, 255);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(9);
            if (texto) doc.text(texto, x + ancho / 2, yInicio + 5.5, { align: "center" });
        });

        [["Promedio", "promedio"], ["Máximo", "maximo"], ["Mínimo", "minimo"]]
            .forEach(([etiqueta, tipo], indiceFila) => {
                const y = yInicio + altoFila * (indiceFila + 1);
                [etiqueta, ...metricas.map(metrica => metrica[tipo])]
                    .forEach((texto, indiceColumna) => {
                        const x = indiceColumna === 0 ? xInicio :
                            xInicio + anchoEtiqueta + (indiceColumna - 1) * anchoColumna;
                        const ancho = indiceColumna === 0 ? anchoEtiqueta : anchoColumna;
                        doc.setFillColor(234, 242, 251);
                        doc.setDrawColor(100, 120, 140);
                        doc.rect(x, y, ancho, altoFila, "FD");
                        doc.setTextColor(20, 42, 70);
                        doc.setFont("helvetica", indiceColumna === 0 ? "bold" : "normal");
                        doc.setFontSize(9);
                        doc.text(String(texto), x + ancho / 2, y + 5.5, { align: "center" });
                    });
            });

        const anchosColumnas = [48, 42, 40, 40, 38, 48];
        const dibujarEncabezadoRegistros = () => {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(14);
            doc.setTextColor(30, 58, 95);
            doc.text("CONSULTA DE REGISTROS", 16, 80);
            const encabezadosTabla = ["Fecha", "Turno", "Sistólica", "Diastólica", "PAM", "Pulsaciones"];
            let x = 16;
            encabezadosTabla.forEach((texto, indice) => {
                doc.setFillColor(30, 58, 95);
                doc.setDrawColor(255, 255, 255);
                doc.rect(x, 84, anchosColumnas[indice], 9, "FD");
                doc.setFont("helvetica", "bold");
                doc.setFontSize(9);
                doc.setTextColor(255, 255, 255);
                doc.text(texto, x + anchosColumnas[indice] / 2, 90, { align: "center" });
                x += anchosColumnas[indice];
            });
            return 93;
        };

        doc.addPage();
        dibujarEncabezadoReporte(doc, tituloReporte);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.setTextColor(0, 0, 0);
        doc.text(`Periodo: ${rangoFecha}`, 16, 73);
        let y = dibujarEncabezadoRegistros();
        const ordenados = [...registrosSemana].sort((a, b) => {
            const fechaDiff = a.fecha.localeCompare(b.fecha);
            if (fechaDiff !== 0) return fechaDiff;
            const ordenTurno = { manana: 1, tarde: 2, noche: 3 };
            const turnoA = a.turno.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
            const turnoB = b.turno.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
            return (ordenTurno[turnoA] || 0) - (ordenTurno[turnoB] || 0);
        });
        for (const registro of ordenados) {
            if (y + 8 > doc.internal.pageSize.getHeight() - 14) {
                doc.addPage();
                dibujarEncabezadoReporte(doc, tituloReporte);
                doc.setFont("helvetica", "normal");
                doc.setFontSize(10);
                doc.setTextColor(0, 0, 0);
                doc.text(`Periodo: ${rangoFecha}`, 16, 73);
                y = dibujarEncabezadoRegistros();
            }
            const fecha = registro.fecha.split("-").reverse().join("/");
            const pam = calcularPAM(registro.sistolica, registro.diastolica);
            const celdas = [fecha, registro.turno, registro.sistolica, registro.diastolica,
                pam === null ? "-" : pam.toFixed(1), registro.pulso];
            let x = 16;
            celdas.forEach((texto, indice) => {
                doc.setDrawColor(100, 120, 140);
                doc.setTextColor(0, 0, 0);
                doc.setFont("helvetica", "normal");
                doc.setFontSize(9);
                doc.rect(x, y, anchosColumnas[indice], 8);
                doc.text(String(texto), x + anchosColumnas[indice] / 2, y + 5.5, { align: "center" });
                x += anchosColumnas[indice];
            });
            y += 8;
        }

        escribirPieDePagina(doc);
        doc.save(`reporte-semanal-${fechaBase}.pdf`);
    } catch (error) {
        console.error("No se pudo generar el reporte semanal:", error);
        alert(`No se pudo generar el reporte semanal: ${error.message}`);
    }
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