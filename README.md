# CardioControl

Aplicación estática publicada en GitHub Pages; Firebase Authentication y Cloud
Firestore almacenan los datos compartidos.

## Activar Firebase

1. En Firebase Console, habilita **Authentication > Sign-in method > Google**
   y **Email/Password**. La aplicación no ofrece registro público: un
   administrador debe crear las cuentas de correo/contraseña en Firebase
   Authentication y los usuarios deben verificar su correo antes de entrar.
2. En **Authentication > Settings > Authorized domains**, agrega
   `pfzambranog.github.io`.
3. En **Firestore Database > Data**, crea un documento por cada cuenta
   autorizada, en la colección `usuariosAutorizados`. Usa como ID el correo
   exacto de Authentication y agrega el campo booleano `activo: true`.
   Antes de publicar las nuevas reglas, crea los documentos para las cuentas
   que deben conservar acceso: `pfzambrano@gmail.com`,
   `olgaedelcarmengarcia@gmail.com` y `pzambrano.zepga@gmail.com`.
4. En **Firestore Database > Rules**, publica el contenido de `firestore.rules`.
   También se puede publicar con Firebase CLI, después de iniciar sesión:

   ```sh
   firebase deploy --only firestore:rules --project cardioolguita
   ```

5. Para agregar una cuenta, créala previamente en Authentication, verifica el
   correo y crea su documento `usuariosAutorizados/{correo}` con `activo: true`.
   Para revocar el acceso, cambia `activo` a `false` o elimina el documento.
   No se requiere modificar ni publicar código por cada cuenta. El inicio de
   sesión acepta Google o correo/contraseña, pero Firestore solo permite leer
   sus propios documentos de autorización y las cuentas activas pueden acceder
   a los datos compartidos.
6. Abre la página, inicia sesión con Google o correo/contraseña y usa
   **Migrar datos guardados en este navegador** en cada dispositivo que tenga
   registros locales pendientes. Los respaldos JSON se pueden cargar con
   **Cargar respaldo**.

La aplicación solo muestra los datos después de autenticar una cuenta autorizada.
Los registros, eliminaciones y cambios de configuración se guardan en Firestore;
los archivos JSON se usan únicamente para importar/exportar respaldos.

## Dashboard y reportes

- La fecha base del dashboard inicia en el día actual y se puede cambiar. Gráficos,
  estadísticas y registros muestran los datos de los siete días que terminan en
  la fecha seleccionada. Si ese periodo no tiene registros, el dashboard muestra
  el aviso correspondiente y oculta sus secciones de resultados.
- **Emitir reporte** genera un PDF con los gráficos, las estadísticas semanales y
  los registros consultados. Conserva el encabezado del reporte e incluye la
  numeración de páginas.
- **Emitir mensual** genera el reporte mensual por turnos con su resumen y número
  de página. Los selectores de mes y año comienzan en el periodo actual.

## Datos fijos y enfermedades previas

- `assets/js/datos_fijos.json` contiene los valores iniciales del paciente y del
  doctor. Edad, peso y estatura se administran desde el encabezado y se sincronizan
  en Firestore.
- `assets/js/enfermedades_previas.json` contiene la lista disponible para el
  selector. Las selecciones, tiempos de diagnóstico y otros diagnósticos se
  sincronizan en el documento `enfermedadesPrevias/principal` de Firestore.
- El botón **Enfermedades previas** abre el formulario para consultar y actualizar
  los diagnósticos del paciente.
- El índice de masa corporal se calcula como peso (kg) dividido por estatura
  (metros) al cuadrado.

## Publicación de las reglas de Firestore

Después de incorporar cambios a `configuracion` o `enfermedadesPrevias`, publica
`firestore.rules` en el proyecto `cardioolguita`. Desde Firebase CLI:

```sh
npx firebase-tools@latest login
npx firebase-tools@latest deploy --only firestore:rules --project cardioolguita
```

Si aparece `Missing or insufficient permissions` al guardar el encabezado,
comprueba primero que las nuevas reglas estén publicadas. Los cambios en
`firestore.rules` no se despliegan automáticamente al fusionar un pull request.

## Datos sensibles

Este repositorio es público y actualmente contiene archivos JSON con datos de
salud e información identificable. Migrar el sitio a Firestore no elimina esos
archivos ni sus versiones del historial público de Git. Antes de compartir o
considerar completa la migración, confirma que los datos necesarios están en
Firestore y gestiona la retirada de los archivos expuestos y del historial
público. Las reglas de Firestore deben publicarse antes de usar la aplicación.
