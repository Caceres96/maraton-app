# Maratón 2028

Plan de maratón que se ajusta al estado físico y mental, con evaluaciones y equipos por invitación. Web instalable, sin compilación.

- `plan.js`: motor del plan (funciones puras). `app.js`: pantallas. `nube.js`: cuentas y datos (Firebase). `config.js`: proyecto de Firebase.
- `firestore.rules`: permisos. Cada persona solo lee y escribe `usuarios/<su id>`. El equipo comparte alias, fecha, km, sesiones cumplidas y ánimos.
- `sw.js`: uso sin conexión. Sube la versión `maraton-vN` al cambiar archivos.
- Al borrar una cuenta se borran sus datos y su ficha; el nombre de los equipos que creó permanece.
- `prueba.*`: nube simulada, solo en localhost (`?simula=ana`), fuera del repositorio.
- Puesta en marcha: `PUBLICAR.md`.
