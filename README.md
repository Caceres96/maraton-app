# Maratón 2028

Plan de maratón que se ajusta al estado físico y mental, con evaluaciones y equipos por invitación. Web instalable, sin compilación.

- `plan.js`: motor del plan (funciones puras). `app.js`: pantallas. `nube.js`: cuentas y datos (Firebase). `config.js`: proyecto de Firebase.
- `archivo.js`: lee actividades exportadas del reloj (.fit, .tcx, .gpx, .zip) en el propio dispositivo.
- `garmin/sincroniza.py`: programa opcional para un ordenador siempre encendido; pasa las carreras de Garmin a la cuenta de su dueño (`usuarios/<id>/garmin`). Guía: `GARMIN.md`.
- `firestore.rules`: permisos. Cada persona solo lee y escribe `usuarios/<su id>`. El equipo comparte alias, fecha, km, sesiones cumplidas, ánimos y el muro: actividades que cada uno publica, comentarios y bravos. Los chequeos, notas y esfuerzo no salen de la cuenta.
- `sw.js`: uso sin conexión. Pide primero a la red, así que los cambios llegan solos; sube `maraton-vN` solo si cambia la versión de Firebase.
- Al borrar una cuenta se borran sus datos y su ficha; el nombre de los equipos que creó permanece.
- `prueba.*`: nube simulada, solo en localhost (`?simula=ana`), fuera del repositorio.
- Puesta en marcha: `PUBLICAR.md`.
