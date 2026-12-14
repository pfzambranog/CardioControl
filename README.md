# CardioControl

Aplicación estática publicada en GitHub Pages; Firebase Authentication y Cloud
Firestore almacenan los datos compartidos.

## Activar Firebase

1. En Firebase Console, habilita **Authentication > Sign-in method > Google**.
2. En **Authentication > Settings > Authorized domains**, agrega
   `pfzambranog.github.io`.
3. En **Firestore Database > Data**, crea un documento por cada cuenta que
   debe conservar acceso, en la colección `usuariosAutorizados`. Usa como ID
   el correo exacto de Google y agrega el campo booleano `activo: true`.
   Antes de publicar las nuevas reglas, crea los documentos para las cuentas
   ya autorizadas: `pfzambrano@gmail.com` y
   `olgaedelcarmengarcia@gmail.com`. Para autorizar
   `pzambrano.zepga@gmail.com`, crea también su documento.
4. En **Firestore Database > Rules**, publica el contenido de `firestore.rules`.
   También se puede publicar con Firebase CLI, después de iniciar sesión:

   ```sh
   firebase deploy --only firestore:rules --project cardioolguita
   ```

5. Abre la página, inicia sesión con Google y usa **Migrar datos guardados en
   este navegador** en cada dispositivo que tenga registros locales pendientes.
   Los respaldos JSON se pueden cargar con **Cargar respaldo**.

Después de esta configuración inicial, puedes autorizar cuentas sin cambiar el
código: crea en Firebase Console un documento `usuariosAutorizados/{correo}`
con `activo: true`. Para revocar el acceso, cambia `activo` a `false` o elimina
el documento. Solo las cuentas autorizadas pueden leer sus propios documentos;
la aplicación no permite administrarlos.

La aplicación solo muestra los datos después de autenticar una cuenta autorizada.
Los registros, eliminaciones y cambios de configuración se guardan en Firestore;
los archivos JSON se usan únicamente para importar/exportar respaldos.

## Datos sensibles

Este repositorio es público y actualmente contiene archivos JSON con datos de
salud e información identificable. Migrar el sitio a Firestore no elimina esos
archivos ni sus versiones del historial público de Git. Antes de compartir o
considerar completa la migración, confirma que los datos necesarios están en
Firestore y gestiona la retirada de los archivos expuestos y del historial
público. Las reglas de Firestore deben publicarse antes de usar la aplicación.
