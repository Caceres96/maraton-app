// Cuentas y datos. Única pieza que conoce Firebase.
import { firebaseConfig } from './config.js';
const V = 'https://www.gstatic.com/firebasejs/13.4.0/firebase-';

async function conFirebase() {
  const [{ initializeApp }, A, F] = await Promise.all([import(V + 'app.js'), import(V + 'auth.js'), import(V + 'firestore.js')]);
  const app = initializeApp(firebaseConfig), auth = A.getAuth(app);
  auth.languageCode = 'es';
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  const ref = p => F.doc(db, p);
  let fallo = () => {};
  const limpiaMovil = async () => { await F.terminate(db); await F.clearIndexedDbPersistence(db).catch(() => {}); };
  // Sin conexión, Firestore guarda en el móvil y envía después: no se espera la respuesta.
  const manda = p => { if (navigator.onLine) return p; p.catch(() => fallo()); return Promise.resolve(); };
  return {
    sesion: cb => A.onAuthStateChanged(auth, u => cb(u && { id: u.uid, correo: u.email, clave: u.providerData.some(p => p.providerId === 'password') })),
    entrar: (c, k) => A.signInWithEmailAndPassword(auth, c, k),
    crear: (c, k) => A.createUserWithEmailAndPassword(auth, c, k),
    google: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    recupera: c => A.sendPasswordResetEmail(auth, c),
    async salir() { await F.waitForPendingWrites(db); await A.signOut(auth); await limpiaMovil(); },
    confirma: k => k === null
      ? A.reauthenticateWithPopup(auth.currentUser, new A.GoogleAuthProvider())
      : A.reauthenticateWithCredential(auth.currentUser, A.EmailAuthProvider.credential(auth.currentUser.email, k)),
    async borraCuenta() { await A.deleteUser(auth.currentUser); await limpiaMovil(); },
    alFallar: f => { fallo = f; },
    lee: async p => { const s = await F.getDocFromServer(ref(p)); return s.exists() ? s.data() : null; },
    ids: async p => (await F.getDocsFromServer(F.collection(db, p))).docs.map(d => d.id),
    pon: (p, v) => manda(F.setDoc(ref(p), v)),
    cambia: (p, v) => manda(F.updateDoc(ref(p), v)),
    quita: p => manda(F.deleteDoc(ref(p))),
    oyeDoc: (p, n, e) => F.onSnapshot(ref(p), { includeMetadataChanges: true }, s => n(s.exists() ? s.data() : null, s.metadata.fromCache), e),
    busca: async (p, campo, v) => (await F.getDocsFromServer(F.query(F.collection(db, p), F.where(campo, '==', v)))).docs.map(d => d.id),
    oyeLista: (p, n, e, max) => F.onSnapshot(max ? F.query(F.collection(db, p), F.orderBy('ts', 'desc'), F.limit(max)) : F.collection(db, p), s => n(Object.fromEntries(s.docs.map(d => [d.id, d.data()]))), e)
  };
}

export async function abreNube() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local && new URLSearchParams(location.search).has('simula')) return (await import('./prueba.js')).simulada();
  return firebaseConfig ? conFirebase() : null;
}
