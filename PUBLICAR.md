# Publicar Maratón 2028

## 1. Firebase (gratis, plan Spark, sin tarjeta)
1. Entra en https://console.firebase.google.com con tu cuenta de Google y crea un proyecto. Google Analytics no hace falta.
2. **Authentication > Comenzar > Método de acceso**: activa «Correo electrónico/contraseña» y «Google».
3. **Authentication > Configuración > Dominios autorizados**: añade `caceres96.github.io`.
4. **Firestore Database > Crear base de datos**: ubicación en Europa (`eur3`) y **modo de producción**. La ubicación no se puede cambiar después.
5. **Firestore > Reglas**: sustituye todo por el contenido de `firestore.rules` y pulsa Publicar. Sin este paso la app no guarda nada.
6. **Configuración del proyecto > Tus apps > Web (`</>`)**: registra la app y copia el objeto `firebaseConfig`.
7. En `config.js`, sustituye `null` por ese objeto y guarda.

`firebaseConfig` no es una contraseña y puede estar en un repositorio público. Lo que protege los datos son las reglas del paso 5.
Nunca subas una «clave privada» de cuenta de servicio: esta app no la usa.

## 2. GitHub Pages
Crea el repositorio público, sube la carpeta y activa Pages desde la rama `main`.
Dirección final: https://caceres96.github.io/maraton-app/

## 3. Comprobar antes de invitar
- Crea tu cuenta y tu plan, recarga y confirma que siguen ahí.
- Crea un equipo, abre la invitación en otro navegador con otra cuenta y comprueba que os veis.
- En Firestore > Reglas > Zona de pruebas: leer `/usuarios/OTRO/datos/perfil` con tu sesión debe salir denegado.
