import { abreNube } from './nube.js';
import { leeActividad } from './archivo.js';
{
const { dia, iso, ds, lunes, hoy, fisico, mental, media, riegel } = Plan;
const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const D = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'], DL = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const ME = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fx = (f, a) => { const [y, m, d] = f.split('-').map(Number); return `${d} ${ME[m - 1]}${a ? ' ' + y : ''}`; };
const num = (x, d = 1) => (+x).toFixed(d).replace(/\.0+$/, '').replace('.', ',');
const lee = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(x) ? x : null; };
const seg = t => { const p = String(t || '').trim().split(':').map(Number); return p.length < 2 || p.length > 3 || p.some(x => !isFinite(x) || x < 0) ? null : p.reduce((a, b) => a * 60 + b, 0); };
const hms = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const hm = s => { const m = Math.round(s / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const ritmo = s => hms(s) + '/km';

const datos = { perfil: null, chequeos: {}, sesiones: {}, tests: {}, movs: {}, subidas: {}, fuerzas: {} };
let borr = {}, plan = null, rehacer = false, listo = false, pend = false;
const LISTAS = ['chequeos', 'sesiones', 'tests', 'movs', 'subidas', 'fuerzas'];
const limpio = o => JSON.parse(JSON.stringify(o));

/* ---------- Datos en la nube ---------- */
let nube = null, usuario = null, yo = null, equipo = {}, miEq = null, eqEstado = '', oyeEq = null;
let muro = { actos: {}, comentarios: {}, bravos: {} }, muroMal = false, oyeMuro = null;
const mio = r => `usuarios/${yo}/${r}`, donde = (l, i) => mio(l === 'perfil' ? 'datos/perfil' : `${l}/${i}`);
const guardar = async (l, i, v) => { await nube.pon(donde(l, i), limpio(v)); if (l === 'perfil') datos.perfil = v; else datos[l] = { ...datos[l], [i]: v }; pinta(); };
const borrar = async (l, i) => { await nube.quita(donde(l, i)); const c = { ...datos[l] }; delete c[i]; datos[l] = c; pinta(); };
const miFicha = () => `equipos/${miEq.codigo}/miembros/${yo}`;
const fichaEquipo = async (v, parcial) => { await (parcial ? nube.cambia(miFicha(), limpio(v)) : nube.pon(miFicha(), limpio(v))); equipo = { ...equipo, [yo]: parcial ? { ...equipo[yo], ...v } : v }; pinta(); };
const enMuro = r => `equipos/${miEq.codigo}/${r}`;
function cierraMuro() { oyeMuro?.forEach(f => f()); oyeMuro = null; muroMal = false; muro = { actos: {}, comentarios: {}, bravos: {} }; }
function abreMuro() {
  if (oyeMuro) return;
  oyeMuro = Object.entries({ actos: 60, comentarios: 200, bravos: 300 }).map(([l, max]) => nube.oyeLista(enMuro(l), v => { muro[l] = v; pinta(); }, () => { muroMal = true; pinta(); }, max));
}
// Primero lo que cuelga de la publicación: las reglas necesitan que aún exista para dejar borrarlo.
async function quitaActo(aid) {
  for (const l of ['comentarios', 'bravos']) await quitaVarios(l, await nube.busca(enMuro(l), 'acto', aid));
  await nube.quita(enMuro('actos/' + aid));
}
async function quitaVarios(l, ids) { for (let i = 0; i < ids.length; i += 25) await Promise.all(ids.slice(i, i + 25).map(x => l === 'actos' ? quitaActo(x) : nube.quita(enMuro(`${l}/${x}`)))); }
async function limpiaMuro(uid) {
  if (muroMal) return;
  await quitaVarios('actos', await nube.busca(enMuro('actos'), 'autor', uid));
  for (const l of ['comentarios', 'bravos']) await quitaVarios(l, await nube.busca(enMuro(l), 'autor', uid));
}
function estado(t) { const e = $('#estado'); e.hidden = !t; e.textContent = t || ''; }
const portada = (t, b = '') => { $('#nav').hidden = true; app.innerHTML = `<section class="hero"><h1>Maratón 2028</h1><p>${t}</p></section>${b ? `<section class="band"><div>${b}</div></section>` : ''}`; };
function conecta() {
  const falla = t => listo ? estado(t) : portada(t, '<button class="p" data-a="recarga">Volver a intentar</button>');
  const reloj = setTimeout(() => falla('No llegan tus datos. No se ha borrado ni guardado nada.'), 15000);
  const faltan = new Set(['perfil', ...LISTAS]);
  const llega = n => { faltan.delete(n); if (faltan.size) return; if (!listo) { clearTimeout(reloj); listo = true; estado(''); setTimeout(sincroniza, 1500); } pinta(); };
  const mal = () => { clearTimeout(reloj); if (yo) falla('No se pueden leer tus datos ahora mismo.'); };
  // Un perfil vacío que solo viene de la copia del móvil no significa que no exista.
  nube.oyeDoc(mio('datos/perfil'), (v, copia) => { if (!v && copia) return; if (listo && JSON.stringify(v) === JSON.stringify(datos.perfil)) return; datos.perfil = v; llega('perfil'); }, mal);
  for (const l of LISTAS) nube.oyeLista(mio(l), v => { datos[l] = v; llega(l); }, mal);
  oyeGarmin();
  nube.oyeDoc(mio('datos/equipo'), (v, copia) => {
    if (!v && copia || eqEstado && v?.codigo === miEq?.codigo) return;
    oyeEq?.(); oyeEq = null; cierraMuro(); miEq = v; equipo = {}; eqEstado = v ? 'carga' : 'sin';
    if (v) oyeEq = nube.oyeLista(`equipos/${v.codigo}/miembros`, m => { equipo = m; eqEstado = m[yo] ? 'ok' : 'fuera'; if (m[yo]) abreMuro(); else cierraMuro(); if (listo) { sincroniza(); pinta(); } }, () => { eqEstado = 'fuera'; equipo = {}; cierraMuro(); pinta(); });
    pinta();
  }, () => {});
}

/* ---------- Carreras que trae garmin/sincroniza.py ---------- */
let garmin = {}, garminEst = null;
function oyeGarmin() {
  nube.oyeLista(mio('garmin'), v => { garmin = v; pinta(); }, () => {});
  nube.oyeDoc(mio('datos/garmin'), v => { const antes = avisoGarmin(); garminEst = v; if (antes !== avisoGarmin() || location.hash === '#ajustes') pinta(); }, () => {});
}
const yaEsta = (fecha, km, salvo) => Object.entries(datos.sesiones).some(([i, r]) => i !== salvo && r.hecho && r.fecha === fecha && Math.abs(r.km - km) < .2);
const pendientes = () => Object.entries(garmin).filter(([, g]) => !g.visto && /^\d{4}-\d\d-\d\d$/.test(g.fecha) && dia(g.fecha) <= hoy() && g.km > 0 && g.seg > 0 && !yaEsta(g.fecha, g.km)).sort((a, b) => a[1].fecha < b[1].fecha ? -1 : 1);
const avisoGarmin = () => !garminEst ? '' : garminEst.error ? String(garminEst.error).slice(0, 200) : Date.now() - N(garminEst.ts) > 2 * 864e5 ? 'Hace más de dos días que no se revisa Garmin. Comprueba que el ordenador que lo hace esté encendido.' : '';
const vGarmin = () => pendientes().map(([i, g]) => `<div class="res mente pila"><h2>Carrera nueva de Garmin</h2><p>${String(+(+g.km).toFixed(2)).replace('.', ',')} km en ${hms(g.seg)}, ${DL[ds(dia(g.fecha))].toLowerCase()} ${fx(g.fecha)}. Falta tu esfuerzo para ajustar el plan.</p><div class="fila"><button class="p" data-a="deGarmin" data-i="${esc(i)}">Marcar esfuerzo</button><button class="txt" data-a="noGarmin" data-i="${esc(i)}">No añadirla</button></div></div>`).join('') + (avisoGarmin() ? `<p class="panel"><strong>Garmin:</strong> ${esc(avisoGarmin())}</p>` : '');

/* ---------- Acceso y equipos ---------- */
const ERR = { 'auth/invalid-credential': 'El correo o la contraseña no coinciden.', 'auth/wrong-password': 'La contraseña no coincide.', 'auth/user-not-found': 'El correo o la contraseña no coinciden.', 'auth/email-already-in-use': 'Ya hay una cuenta con ese correo. Entra con ella o recupera la contraseña.', 'auth/weak-password': 'Usa una contraseña de 8 caracteres o más.', 'auth/password-does-not-meet-requirements': 'La contraseña no cumple los requisitos. Hazla más larga y variada.', 'auth/invalid-email': 'Revisa el correo.', 'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.', 'auth/network-request-failed': 'No hay conexión.', 'auth/popup-closed-by-user': 'Has cerrado la ventana de Google.', 'auth/popup-blocked': 'El navegador ha bloqueado la ventana de Google. Usa el correo.', 'auth/operation-not-allowed': 'Esta forma de entrar no está activada.', 'auth/unauthorized-domain': 'Esta dirección web no está autorizada en Firebase.' };
const errAcceso = e => ERR[e?.code] || 'No se ha podido completar. Inténtalo de nuevo.';
const COD = /^[A-Z2-9]{10}$/;
const leeInvita = () => { try { return COD.test(localStorage.invita) ? localStorage.invita : ''; } catch { return ''; } };
{
  const u = new URL(location.href), c = (u.searchParams.get('equipo') || '').toUpperCase();
  if (COD.test(c)) { try { localStorage.invita = c; } catch { } u.searchParams.delete('equipo'); history.replaceState(null, '', u); }
}
let modo = 'crear';
function vAcceso() {
  const nuevo = modo === 'crear';
  portada(leeInvita() ? 'Te han invitado a un equipo. Crea tu cuenta y tu plan, y podrás unirte.' : 'Un plan que se ajusta a tu cuerpo y a tu cabeza, con tus amigos animando.', `<form id="fAcceso" class="panel pila" style="max-width:520px"><h2>${nuevo ? 'Crear cuenta' : 'Entrar'}</h2>
  <label for="aCorreo">Correo<input id="aCorreo" name="correo" type="email" autocomplete="email" required value="${esc(borr.correo || '')}"></label>
  <label for="aClave">Contraseña ${nuevo ? '<span class="soft">8 caracteres o más</span>' : ''}<input id="aClave" type="password" autocomplete="${nuevo ? 'new-password' : 'current-password'}" ${nuevo ? 'minlength="8"' : ''} required></label>
  <p id="fErr" role="alert" style="color:var(--hot);font-weight:600"></p><button class="p">${nuevo ? 'Crear cuenta' : 'Entrar'}</button><button type="button" data-a="google">Continuar con Google</button>
  <div class="fila"><button type="button" class="txt" data-a="modo">${nuevo ? 'Ya tengo cuenta' : 'Crear una cuenta nueva'}</button>${nuevo ? '' : '<button type="button" class="txt" data-a="recupera">He olvidado la contraseña</button>'}</div></form>`);
}
const codigo = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(10)); return [...b].map(x => A[x % 32]).join(''); };
const enlace = () => `${location.origin}${location.pathname}?equipo=${miEq.codigo}`;
async function entraEquipo(cod, alias, nombre) {
  let e = { nombre, creador: yo };
  if (nombre) await nube.pon('equipos/' + cod, e); else { e = await nube.lee('equipos/' + cod); if (!e) return false; }
  await nube.pon(`equipos/${cod}/miembros/${yo}`, { alias, animos: [], ...resumen() });
  await nube.pon(mio('datos/equipo'), { codigo: cod, nombre: String(e.nombre).slice(0, 40), creador: e.creador });
  try { localStorage.removeItem('invita'); } catch { }
  return true;
}
async function saleEquipo() { if (eqEstado === 'ok') { await limpiaMuro(yo); await nube.quita(miFicha()); } await nube.quita(mio('datos/equipo')); }
async function arranca() {
  try { nube = await abreNube(); } catch { return portada('No se ha podido cargar la app. Revisa la conexión.', '<button class="p" data-a="recarga">Volver a intentar</button>'); }
  if (!nube) return portada('Falta conectar la app con su base de datos. Sigue los pasos de PUBLICAR.md.');
  nube.alFallar(() => aviso('Un cambio hecho sin conexión no se ha podido guardar.'));
  nube.sesion(u => { if (yo) { if (u?.id !== yo) location.reload(); return; } usuario = u; if (u) { yo = u.id; portada('Cargando tus datos…'); conecta(); } else vAcceso(); });
}
let tAviso;
function aviso(t) { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => a.hidden = true, 6000); }
async function intenta(f, ok) { try { await Promise.race([f(), new Promise((_, no) => setTimeout(no, 15000))]); if (ok) aviso(ok); return true; } catch { aviso('No se ha podido confirmar el guardado. Revisa la conexión e inténtalo de nuevo.'); return false; } }

/* ---------- Datos derivados ---------- */
const HOY = () => iso(hoy());
const semActual = () => plan.semanas.find(s => dia(s.ini) === lunes(hoy()));
const todas = () => plan.semanas.flatMap(s => s.sesiones);
const kmSemana = ini => Object.values(datos.sesiones).filter(r => r.hecho && lunes(dia(r.fecha)) === dia(ini)).reduce((a, r) => a + r.km, 0);
const tests = () => Object.entries(datos.tests).map(([id, t]) => ({ id, ...t, cinco: riegel(t.seg, t.km, 5) })).sort((a, b) => a.fecha < b.fecha ? -1 : 1);
function ritmos() { const t = tests().at(-1); if (!t) return null; const p = t.cinco / 5; return { rodaje: [p * 1.25, p * 1.4], larga: [p * 1.25, p * 1.4], control: [p * 1.25, p * 1.4] }; }
const rTxt = tipo => { const r = ritmos()?.[tipo]; return r ? `Orientativo: ${hms(r[0])}–${ritmo(r[1])}` : ''; };
const MENTE = ['Antes de salir, decide una sola intención para hoy: soltar los hombros, por ejemplo.', 'Al terminar, anota una cosa que hayas hecho bien, aunque la sesión fuera mala.', 'Elige una frase corta para los momentos duros y pruébala hoy.', 'Divide la carrera en tramos y piensa solo en el que estás corriendo.', 'Dedica dos minutos a imaginarte los últimos kilómetros del maratón con calma.', 'Si llega el «no puedo», espera cinco minutos antes de decidir nada.'];

/* ---------- Equipo: solo se comparte lo que devuelve resumen() ---------- */
const cumple = r => !!r && (r.hecho || r.kmPlan === 0);          // respetar un descanso indicado también cuenta
function resumen() {
  return { fecha: datos.perfil.fecha, semanas: plan.semanas.filter(s => dia(s.ini) <= lunes(hoy()) && s.sesiones.length).slice(-8).map(s => ({ ini: s.ini, km: +kmSemana(s.ini).toFixed(1), h: s.sesiones.filter(x => cumple(datos.sesiones[x.id])).length, t: s.sesiones.length })) };
}
let sinc = false;
async function sincroniza() {
  const f = eqEstado === 'ok' && equipo[yo]; if (!f || !datos.perfil || sinc) return;
  const p = Plan.genera(datos.perfil, datos); plan = p; const r = resumen();
  if (JSON.stringify([r.fecha, r.semanas]) === JSON.stringify([f.fecha, f.semanas])) return;
  sinc = true; try { await fichaEquipo(r, true); } catch { } finally { sinc = false; }
}
const lista = x => Array.isArray(x) ? x : [];
const N = x => isFinite(+x) ? +x : 0;
const gente = () => Object.entries(equipo).map(([id, m]) => {
  const W = lista(m.semanas), a = W.find(s => s?.ini === iso(lunes(hoy()))) || { km: 0, h: 0, t: 0 };
  let racha = 0; for (const s of W.filter(s => s?.ini < iso(lunes(hoy()))).reverse()) { if (N(s.t) && N(s.h) / N(s.t) >= .75) racha++; else break; }
  return { id, alias: String(m.alias || 'Sin nombre').slice(0, 30), km: N(a.km), h: N(a.h), t: N(a.t), racha, fecha: /^\d{4}-\d\d-\d\d$/.test(m.fecha) ? m.fecha : null, animos: lista(m.animos) };
}).sort((a, b) => (b.id === yo) - (a.id === yo) || a.alias.localeCompare(b.alias));
const animos = () => { const G = gente(), nom = i => G.find(g => g.id === i)?.alias; return G.flatMap(g => g.animos.map(a => ({ de: g.id, deN: g.alias, para: a?.para, paraN: a?.para === 'todos' ? 'todo el equipo' : nom(a?.para), txt: String(a?.txt || '').slice(0, 140), ts: N(a?.ts) }))).filter(a => a.paraN && a.txt).sort((a, b) => b.ts - a.ts); };
const cuando = ts => { const m = Math.max(0, Math.floor((Date.now() - ts) / 6e4)); return m < 60 ? 'hace un momento' : m < 1440 ? `hace ${Math.floor(m / 60)} h` : `hace ${Math.floor(m / 1440)} d`; };
const TIPOS = { rodaje: 'Rodaje', larga: 'Tirada larga', calidad: 'Entreno de ritmo', hito: 'Prueba larga', carrera: 'Maratón', bici: 'Bici', nado: 'Natación', fuerza: 'Fuerza', monte: 'Senderismo', paseo: 'Caminata', otra: 'Otra actividad' };
const OTRAS = ['bici', 'nado', 'fuerza', 'monte', 'paseo', 'otra'];
const nombreDe = uid => String(equipo[uid]?.alias || 'Alguien').slice(0, 30);
const deActo = (l, aid) => Object.entries(muro[l]).filter(([, x]) => x?.acto === aid).map(([id, x]) => ({ id, ...x, ts: N(x.ts) })).sort((a, b) => a.ts - b.ts);
const cara = uid => `<span class="cara" aria-hidden="true">${esc([...nombreDe(uid)][0].toUpperCase())}</span>`;
function tarjeta(id, a) {
  const km = N(a.km), min = N(a.min), otra = OTRAS.includes(a.tipo), B = deActo('bravos', id), C = deActo('comentarios', id), mio = B.some(b => b.autor === yo), f = /^\d{4}-\d\d-\d\d$/.test(a.fecha) ? a.fecha : HOY(), n = hoy() - dia(f), quien = B.map(b => b.autor === yo ? 'ti' : nombreDe(b.autor));
  return `<article class="acto" id="act-${esc(id)}" aria-label="Actividad de ${esc(nombreDe(a.autor))}"><header>${cara(a.autor)}<div><h3>${esc(nombreDe(a.autor))}${a.autor === yo ? ' <span class="soft">(tú)</span>' : ''}</h3><p class="soft">${Object.hasOwn(TIPOS, a.tipo) ? TIPOS[a.tipo] : 'Carrera'} · ${n === 0 ? 'hoy' : n === 1 ? 'ayer' : fx(f, 1)}</p></div></header>
  ${a.txt ? `<p>${esc(String(a.txt).slice(0, 280))}</p>` : ''}${trazo(a.ruta, nombreDe(a.autor))}
  <div class="grande">${km > 0 ? `${kmTxt(km)} <small>km</small>` : hms(min * 60)}</div>${km > 0 && min > 0 ? trio([[hms(min * 60), 'tiempo'], ...(otra ? [] : [[hms(min * 60 / km), 'ritmo por km']])]) : km > 0 ? '' : '<p class="soft">tiempo</p>'}
  ${quien.length ? `<p class="soft">Bravo de ${esc(quien.slice(0, 3).join(', '))}${quien.length > 3 ? ` y ${quien.length - 3} más` : ''}</p>` : ''}
  <div class="fila">${a.autor === yo ? '' : `<button class="${mio ? 'p' : ''}" data-a="bravo" data-i="${esc(id)}" aria-pressed="${mio}">Bravo${B.length ? ' · ' + B.length : ''}</button>`}${a.autor === yo || miEq.creador === yo ? `<button class="txt" data-a="quitaActo" data-i="${esc(id)}">Quitar del muro</button>` : ''}${a.autor === yo && datos.sesiones[id.slice(yo.length + 1)]?.hecho ? `<button data-a="ses" data-i="${esc(id.slice(yo.length + 1))}">Ver mi carrera</button>` : ''}</div>
  <details id="com-${esc(id)}"><summary><span>${C.length ? `${C.length} ${C.length === 1 ? 'comentario' : 'comentarios'}` : 'Comentar'}</span></summary>${C.map(c => `<div class="com">${cara(c.autor)}<div><p><strong>${esc(nombreDe(c.autor))}</strong> <span class="soft">${cuando(c.ts)}</span></p><p>${esc(String(c.txt || '').slice(0, 280))}</p>${c.autor === yo || a.autor === yo || miEq.creador === yo ? `<button class="txt" data-a="quitaCom" data-i="${esc(c.id)}">Borrar</button>` : ''}</div></div>`).join('')}
  <form class="fila fCom" data-i="${esc(id)}"><input id="c-${esc(id)}" name="c-${esc(id)}" value="${esc(val('c-' + id))}" maxlength="280" required autocomplete="off" placeholder="Escribe un comentario" aria-label="Comentario para ${esc(nombreDe(a.autor))}"><button>Enviar</button></form></details></article>`;
}
const vMuro = (A, G) => {
  const T = [...Object.entries(muro.actos).map(([id, a]) => ({ ts: N(a.ts), h: () => tarjeta(id, a) })), ...A.map(a => ({ ts: a.ts, h: () => `<article class="acto"><header>${cara(a.de)}<div><h3>${esc(a.deN)}</h3><p class="soft">Ánimos para ${a.para === yo ? 'ti' : esc(a.paraN)} · ${cuando(a.ts)}</p></div></header><p>${esc(a.txt)}</p></article>` }))].sort((a, b) => b.ts - a.ts).slice(0, 60);
  return `<h2>Muro</h2>${muroMal ? '<p class="panel">Las actividades del muro no están disponibles ahora. El resto del equipo funciona.</p>' : `<div class="fila"><button class="p" data-a="extra">Registrar una carrera</button><button data-a="invita">Invitar</button></div>
  <details id="otraAct"><summary><span>Publicar otro deporte</span></summary><form id="fActo" class="pila" style="padding-bottom:16px">${deReloj('oArch')}${opciones('oTipo', 'Actividad', OTRAS.map(o => [o, o === 'otra' ? 'Otra' : TIPOS[o]]))}<div class="campos">${campo('oFecha', 'Fecha', '', `type="date" max="${HOY()}"`, 'vacía = hoy')}${campo('oMin', 'Duración (min)', '', 'inputmode="numeric" required')}${campo('oKm', 'Distancia (km)', '', 'inputmode="decimal"', 'opcional')}</div>${campo('oTxt', 'Cuéntalo al equipo', '', 'maxlength="280" autocomplete="off"', 'opcional')}<div class="pila verRuta">${verRuta('o')}</div><p class="soft">Solo sale en el muro: no suma kilómetros a tu plan de carrera.</p><button class="p">Publicar</button></form></details>`}
  <details id="envAni"><summary><span>Enviar ánimos</span></summary><form id="fAnimo" class="pila" style="padding-bottom:16px"><label for="aPara">Para<select id="aPara" name="aPara"><option value="todos">Todo el equipo</option>${G.filter(g => g.id !== yo).map(g => `<option value="${esc(g.id)}" ${val('aPara') === g.id ? 'selected' : ''}>${esc(g.alias)}</option>`).join('')}</select></label><div class="ops">${FRASES.map((f, i) => `<button type="button" data-a="frase" data-i="${i}">${f}</button>`).join('')}</div>${campo('aTxt', 'Mensaje', '', 'maxlength="140" required')}<button class="p">Enviar</button></form></details>
  ${T.length ? T.map(t => t.h()).join('') : '<p class="soft">Aún no hay nada. Al registrar una carrera, deja marcada «Publicar en el muro» y aparecerá aquí.</p>'}`;
};
const filaAnimo = a => `<li style="padding:12px 0"><strong>${esc(a.deN)}</strong> a ${a.para === yo ? 'ti' : esc(a.paraN)} <span class="soft">${cuando(a.ts)}</span><p>${esc(a.txt)}</p></li>`;
const FRASES = ['¡Bien hecho!', 'Hoy cuesta, pero sales igual.', 'Descansar también es entrenar.', '¿Corremos juntos esta semana?'];
function vEquipo() {
  const G = gente(), y = equipo[yo], h = G.reduce((a, g) => a + g.h, 0), t = G.reduce((a, g) => a + g.t, 0), km = G.reduce((a, g) => a + g.km, 0), A = animos().slice(0, 20);
  if (miEq && !y) return `<section class="hero"><h1>${esc(miEq.nombre)}</h1><p>${eqEstado === 'fuera' ? 'Ya no formas parte de este equipo.' : 'Cargando el equipo…'}</p></section>${eqEstado === 'fuera' ? '<section class="band"><div><button class="p" data-a="olvidaEq">Elegir otro equipo</button></div></section>' : ''}`;
  if (!miEq) {
    const inv = leeInvita();
    return `<section class="hero"><h1>Equipo</h1><p>Corred cada uno a vuestro nivel y animaos entre todos.</p></section><section class="band"><div class="dos"><div class="pila">
  <form id="fUnir" class="panel pila"><h2>${inv ? 'Aceptar la invitación' : 'Unirme con un código'}</h2>${campo('eCod', 'Código del equipo', inv, 'maxlength="10" required autocapitalize="characters" autocomplete="off"')}${campo('alias', 'Tu nombre en el equipo', '', 'maxlength="30" required autocomplete="nickname"')}<button class="p">Entrar en el equipo</button></form>
  <form id="fCrear" class="panel pila"><h2>Crear un equipo</h2>${campo('eNom', 'Nombre del equipo', '', 'maxlength="40" required')}${campo('alias2', 'Tu nombre en el equipo', '', 'maxlength="30" required autocomplete="nickname"')}<button class="p">Crear equipo</button></form></div>
  <div class="pila"><h3>El equipo verá</h3><p>Tu nombre, la fecha de tu carrera, tus km semanales, tus sesiones cumplidas, los mensajes que envíes y las actividades que publiques en el muro, con distancia, tiempo y ritmo. El dibujo del recorrido, solo si lo marcas. Al registrar cada carrera decides si se publica.</p><h3>El equipo no verá</h3><p>Tus chequeos físicos y mentales, pulso, dolores, notas, esfuerzo percibido, sesiones de fuerza ni evaluaciones.</p></div></div></section>`;
  }
  return `<section class="hero"><p>${esc(miEq.nombre)}</p><h1>${t ? `${h} de ${t} sesiones cumplidas` : 'Vuestra semana'}</h1><p>Entre todos, esta semana: ${num(km)} km.</p><div style="height:14px;border-radius:7px;background:#ffffff40;margin:16px auto 10px;overflow:hidden"><div style="height:100%;width:${t ? Math.min(100, h / t * 100) : 0}%;background:#fff"></div></div></section>
  <section class="band"><div class="dos"><div class="pila">${vMuro(A, G)}</div>
  <div class="pila"><h2>${G.length === 1 ? 'De momento estás tú' : G.length + ' personas'}</h2><div class="panel pila"><h3>Invitar</h3><p>Código: <strong>${esc(miEq.codigo)}</strong>. Quien lo tenga puede entrar, así que compártelo solo con tus amigos.</p><div><button class="p" data-a="invita">Compartir invitación</button></div></div>
  <ul class="lista">${G.map(g => `<li style="padding:14px 0"><div class="fila" style="justify-content:space-between"><h3>${esc(g.alias)}${g.id === yo ? ' <span class="tag b" style="font-family:var(--b)">Tú</span>' : ''}</h3><span class="km">${num(g.km)} km</span></div><div style="height:10px;border-radius:5px;background:var(--panel);margin:8px 0;overflow:hidden"><div style="height:100%;width:${g.t ? Math.min(100, g.h / g.t * 100) : 0}%;background:var(--blue)"></div></div><p class="soft">${g.h} de ${g.t} sesiones${g.racha ? ` · ${g.racha} ${g.racha === 1 ? 'semana seguida' : 'semanas seguidas'} cumpliendo` : ''}${g.fecha && dia(g.fecha) >= hoy() ? ` · faltan ${dia(g.fecha) - hoy()} días` : ''}</p>${miEq.creador === yo && g.id !== yo ? `<button class="txt" data-a="expulsa" data-i="${esc(g.id)}">Quitar del equipo</button>` : ''}</li>`).join('')}</ul><p class="soft">No hay clasificación: cada barra mide el plan de cada uno, no quién corre más. Un descanso indicado por la app cuenta como cumplido.</p><div><button class="txt" data-a="salir">Salir del equipo</button></div></div></div></section>`;
}

/* ---------- Gráficos ---------- */
function terreno(svg) {
  const W = svg.clientWidth || 600, H = 190, b = 26, S = plan.semanas, m = Math.max(...S.map(s => s.km < 60 || s.k ? s.km : 0), 10), x = i => (i + .5) * W / S.length, y = v => H - b - v / m * (H - b - 34);
  const val = S.map(s => s.k ? s.km : 42.2), act = Math.max(0, S.findIndex(s => s.ini === iso(lunes(hoy()))));
  const linea = S.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(val[i]).toFixed(1)}`).join('');
  const area = (a, z) => `M${x(a)} ${H - b}` + S.slice(a, z + 1).map((s, i) => `L${x(a + i)} ${y(val[a + i])}`).join('') + `L${x(z)} ${H - b}Z`;
  const fs = []; S.forEach((s, i) => { if (!fs.length || fs.at(-1).f !== s.fase) fs.push({ f: s.fase, a: i }); fs.at(-1).z = i; });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = fs.map((f, i) => `<rect x="${x(f.a) - W / S.length / 2}" y="0" width="${(f.z - f.a + 1) * W / S.length}" height="${H - b}" fill="#fff" opacity="${i % 2 ? .09 : 0}"/>` + ((f.z - f.a + 1) * W / S.length > f.f.length * 7.2 ? `<text x="${(x(f.a) + x(f.z)) / 2}" y="${H - 7}" fill="#fff" text-anchor="middle" style="font:500 14px var(--b)">${f.f}</text>` : '')).join('')
    + `<path d="${area(0, S.length - 1)}" fill="#fff" opacity=".3"/><path d="${area(0, act)}" fill="#fff"/><path d="${linea}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>`
    + `<line x1="${x(act)}" x2="${x(act)}" y1="${y(val[act])}" y2="${y(val[act]) - 24}" stroke="#fff" stroke-width="2"/><circle cx="${x(act)}" cy="${y(val[act]) - 26}" r="7" fill="#ff5a36" stroke="#fff" stroke-width="2"/>`
    + `<g transform="translate(${W - 3 - W / S.length / 2} ${y(42.2)})"><line y2="-28" stroke="#fff" stroke-width="2"/><path d="M0-28h-22l5 7-5 7h22z" fill="#ff5a36"/></g>`;
  const cap = $('#terLee'), di = i => { const s = S[i]; cap.textContent = `Semana ${i + 1} (${fx(s.ini, 1)}): ${s.k ? num(s.km) + ' km · ' + s.fase + (s.descarga ? ' · descarga' : '') : 'carrera, 42,2 km'}`; };
  svg.onpointermove = svg.onpointerdown = e => di(Math.max(0, Math.min(S.length - 1, Math.floor((e.clientX - svg.getBoundingClientRect().left) / W * S.length))));
  svg.onpointerleave = () => di(act); di(act);
}
// series: [{nombre,color,pts:[{x (número de día),v,t}]}]
function lineas(el, series, { fmt, min, max }) {
  const svg = el.querySelector('svg'), W = svg.clientWidth || 500, H = 210, l = 52, r = 14, all = series.flatMap(s => s.pts);
  const x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x)), vs = all.map(p => p.v), pad = (Math.max(...vs) - Math.min(...vs)) * .15 || Math.max(...vs) * .05;
  const a = min ?? Math.min(...vs) - pad, z = max ?? Math.max(...vs) + pad, X = v => x1 === x0 ? (l + W - r) / 2 : l + 8 + (v - x0) / (x1 - x0) * (W - l - r - 16), Y = v => 12 + (z - v) / (z - a) * (H - 44);
  const T = [a, (a + z) / 2, z];
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = T.map(t => `<line x1="${l}" x2="${W - r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${l - 8}" y="${Y(t) + 5}" text-anchor="end">${fmt(t)}</text>`).join('')
    + `<text x="${l}" y="${H - 6}">${fx(iso(x0))}</text>` + (x1 > x0 ? `<text x="${W - r}" y="${H - 6}" text-anchor="end">${fx(iso(x1), 1)}</text>` : '')
    + series.map(s => `<path d="${s.pts.map((p, i) => (i ? 'L' : 'M') + X(p.x) + ' ' + Y(p.v)).join('')}" fill="none" stroke="${s.color}" stroke-width="2"/>` + s.pts.map(p => `<circle cx="${X(p.x)}" cy="${Y(p.v)}" r="4.5" fill="${s.color}" stroke="var(--bg)" stroke-width="2"/>`).join('')).join('');
  const cap = el.querySelector('.lee'), xs = [...new Set(all.map(p => p.x))].sort((p, q) => p - q);
  const di = q => cap.textContent = `${fx(iso(q), 1)}: ` + series.map(s => { const p = s.pts.find(p => p.x === q); return p ? (series.length > 1 ? s.nombre + ' ' : '') + p.t : ''; }).filter(Boolean).join(' · ');
  svg.onpointermove = svg.onpointerdown = e => { const px = e.clientX - svg.getBoundingClientRect().left; di(xs.reduce((m, q) => Math.abs(X(q) - px) < Math.abs(X(m) - px) ? q : m)); };
  di(xs.at(-1));
}
function barras(el, filas) {
  const svg = el.querySelector('svg'), W = svg.clientWidth || 500, H = 210, l = 34, m = Math.max(5, ...filas.flatMap(f => [f.plan, f.hecho])), w = (W - l) / filas.length, Y = v => H - 28 - v / m * (H - 44), g = Math.min(28, w - 4);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = [0, m / 2, m].map(t => `<line x1="${l}" x2="${W}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${l - 6}" y="${Y(t) + 5}" text-anchor="end">${num(t, 0)}</text>`).join('')
    + filas.map((f, i) => { const c = l + i * w + w / 2; return `<rect x="${c - g / 2}" y="${Y(f.hecho)}" width="${g}" height="${Y(0) - Y(f.hecho)}" rx="3" fill="var(--blue)"/><line x1="${c - g / 2 - 2}" x2="${c + g / 2 + 2}" y1="${Y(f.plan)}" y2="${Y(f.plan)}" stroke="var(--hot)" stroke-width="3"/>` + (i === 0 || i === filas.length - 1 && filas.length > 2 ? `<text x="${i ? W : c - g / 2}" y="${H - 6}" text-anchor="${i ? 'end' : 'start'}">${fx(f.ini)}</text>` : ''); }).join('');
  const cap = el.querySelector('.lee'), di = i => cap.textContent = `Semana del ${fx(filas[i].ini)}: ${num(filas[i].hecho)} de ${num(filas[i].plan)} km`;
  svg.onpointermove = svg.onpointerdown = e => di(Math.max(0, Math.min(filas.length - 1, Math.floor((e.clientX - svg.getBoundingClientRect().left - l) / w)))); di(filas.length - 1);
}

/* ---------- Piezas ---------- */
const val = (n, d = '') => borr[n] ?? d;
const campo = (n, t, d = '', at = '', ay = '') => `<label for="${n}">${t}${ay ? ` <span class="soft">${ay}</span>` : ''}<input id="${n}" name="${n}" value="${esc(val(n, d))}" ${at}></label>`;
const escala = (n, t, a, b) => `<fieldset><legend>${t}</legend><div class="esc">${[1, 2, 3, 4, 5].map(i => `<label><input type="radio" id="${n}-${i}" name="${n}" value="${i}" ${+val(n) === i ? 'checked' : ''}>${i}</label>`).join('')}</div><div class="ext"><span>${a}</span><span>${b}</span></div></fieldset>`;
const opciones = (n, t, ops, d) => `<fieldset><legend>${t}</legend><div class="ops">${ops.map(([v, x]) => `<label><input type="radio" id="${n}-${v}" name="${n}" value="${v}" ${String(val(n, d)) === String(v) ? 'checked' : ''}>${x}</label>`).join('')}</div></fieldset>`;
// Ruta: "x,y x,y …" de 0 a 1000. Se valida siempre antes de dibujar, porque puede venir de otra persona.
const trazo = (t, deQuien) => {
  if (typeof t !== 'string' || t.length > 1500 || !/^\d{1,4},\d{1,4}( \d{1,4},\d{1,4}){2,}$/.test(t)) return '';
  const P = t.split(' ').map(p => p.split(',').map(Number)), W = Math.max(...P.map(p => p[0])), H = Math.max(...P.map(p => p[1])), z = P.at(-1);
  return `<svg class="ruta" viewBox="-40 -40 ${W + 80} ${H + 80}" role="img" aria-label="Forma del recorrido${deQuien ? ' de ' + esc(deQuien) : ''}"><polyline points="${t}" fill="none" stroke="currentColor" stroke-width="8"/><circle class="ini" cx="${P[0][0]}" cy="${P[0][1]}" r="1"/><circle class="fin" cx="${z[0]}" cy="${z[1]}" r="1"/></svg>`;
};
const rutas = { l: null, o: null };
const verRuta = k => rutas[k] ? casilla(k + 'Ruta', 'Mostrar el recorrido: solo el dibujo, sin mapa ni lugar, y sin los primeros y últimos 200 m', false) + trazo(rutas[k]) : '';
const deReloj = id => `<details id="d-${id}"><summary><span>Importar de Garmin u otro reloj</span></summary><div class="pila" style="padding-bottom:16px"><label for="${id}">Archivo de la actividad<input type="file" id="${id}" data-f></label><p class="soft">En Garmin Connect, desde el ordenador: abre la actividad, rueda dentada, Exportar original o TCX. También vale GPX. El archivo no se sube: se copian la fecha, la distancia, el tiempo y el dibujo del recorrido. El equipo solo ve el dibujo si marcas la casilla.</p><p class="leido" role="status" style="font-weight:600" hidden></p></div></details>`;
const casilla = (n, t, d) => `<label class="chk" for="${n}"><input type="checkbox" id="${n}" name="${n}" ${val(n, d) ? 'checked' : ''}><span>${t}</span></label>`;
// Esfuerzo en tres caritas. Se guarda como 3, 6 o 9 sobre 10, para que el plan y los registros antiguos (1–10) sigan valiendo.
const CARAS = [[3, '🙂', 'Fácil', 'podía hablar'], [6, '😐', 'Más o menos', 'frases cortas'], [9, '😓', 'Sudor', 'casi sin aliento']];
const carita = x => { const v = String(x).split('–').map(Number), m = v.reduce((a, b) => a + b, 0) / v.length; return CARAS[m < 5 ? 0 : m < 7.5 ? 1 : 2]; };
const caraTxt = x => `<span aria-hidden="true">${carita(x)[1]}</span> ${carita(x)[2].toLowerCase()}`;
const ESC = [['energia', 'Energía', 'Agotado', 'Lleno'], ['sueno', 'Sueño de anoche', 'Muy malo', 'Muy bueno'], ['piernas', 'Piernas', 'Muy cargadas', 'Frescas'], ['animo', 'Ánimo', 'Muy bajo', 'Muy bueno'], ['calma', 'Calma', 'Muy estresado', 'Tranquilo'], ['ganas', 'Ganas de entrenar', 'Ninguna', 'Muchas']];

function fichaSesion(s, r, sinTit) {
  return `${sinTit ? '' : `<h3>${esc(s.nombre)}</h3>`}${s.km && !sinTit ? `<div class="grande">${num(s.km)} <small>km</small></div>` : ''}<p>${esc(s.que)}</p>${s.rpe ? `<p class="soft">Esfuerzo previsto: ${caraTxt(s.rpe)}. ${s.sinRitmo ? 'Hoy, sin ritmo objetivo.' : rTxt(s.tipo)}</p>` : ''}${r ? `<p><strong>${r.hecho ? `Hecho: ${num(r.km)} km en ${hms(r.min * 60)}, esfuerzo ${caraTxt(r.rpe)}.` : 'Marcada como no hecha.'}</strong></p>` : ''}`;
}
// Sesión que toca de verdad, tras el chequeo
function efectiva(s) { const c = datos.chequeos[s.fecha]; if (!c) return { s, a: null }; const a = Plan.ajusta(s, c); return { a, s: c.original && !a.forzado ? s : a.sesion, orig: c.original && !a.forzado }; }

/* ---------- Fuerza: rutinas en casa con vídeos de Chuy Almada (solo enlaces) ---------- */
const VID = {
  piernas0: ['PDkT8z_uiyg', 'Piernas para principiantes', '20 min', 'Necesitas una silla. Movimientos lentos y controlados.'],
  core0: ['EBwbagwN9HM', 'Abdomen para principiantes', '12 min', 'Si notas la zona lumbar, para y descansa.'],
  piernas: ['1rrYpnslXqI', 'Piernas y glúteos', '11 min', 'Sentadillas y zancadas. Cuando te resulte fácil, hazlo con una mochila cargada.'],
  gemelos: ['hzDjRsrP_Ig', 'Pantorrillas, solo hasta el minuto 11', '10 min', 'Para en el minuto 11, antes de la comba: los saltos vienen más adelante.', 680],
  saltos: ['hzDjRsrP_Ig', 'Pantorrillas y comba, el vídeo entero', '17 min', 'La comba es la parte de saltos: bajitos y suaves. Si no tienes, haz el mismo gesto sin ella. Si algo molesta, para.'],
  femorales: ['jzFXQvKc1ek', 'Femorales', '14 min', 'Sáltate el ejercicio en que hay que sujetar los pies si no tienes dónde o te cuesta.'],
  core: ['B2UK3aTTUQ0', 'Abdomen', '10 min', 'A tu ritmo: mejor pocas repeticiones bien hechas.'],
  cuerpo0: ['1Ue8uT4lT30', 'Cuerpo entero para principiantes', '20 min', 'Ten una silla cerca para apoyarte en algunos ejercicios.'],
  corto: ['yd5DLP_WwPk', 'Abdomen corto', '8 min', 'Sin material, en el suelo. Haz pausas cuando las necesites.'],
  piernas2: ['SasACgGscHg', 'Piernas completas', '17 min', 'Sin pesas. Ten una silla para apoyarte.'],
  plancha: ['73iMl00t5SY', 'Abdomen con planchas', '10 min', 'Sin material. Si te cuesta, apoya las rodillas.'],
  reto: ['cfvGJm7tzMU', 'Reto de plancha', '10 min', 'Sin material. Es exigente: apoya las rodillas o para cuando pierdas la postura.'],
  cuerpo1: ['mgmKXvfmCU4', 'Empezar de cero, cuerpo entero', '19 min', 'Sin material. A tu ritmo.'],
  sentado: ['weTlqKiO7cA', 'Cardio sentado', '10 min', 'Solo necesitas una silla. Cuida las rodillas.'],
  torso: ['hydNsnnOnow', 'Brazos, pecho y espalda', '23 min', 'Solo necesitas una silla firme. Es exigente: haz las flexiones con las rodillas apoyadas si te hace falta.'],
  espalda: ['NyRSsVb9ydg', 'Espalda', '12 min', 'En el suelo. Ten una toalla a mano.'],
  silla: ['vsKEyZSyPMQ', 'Fuerza y cardio en silla', '20 min', 'Una silla y unas mancuernas ligeras, o dos botellas de agua.'],
  suave: ['9G_HpbziQW4', 'Cardio sin saltos', '16 min', 'Sin material.'],
  calienta: ['RtGwaCJEXOk', 'Calentamiento', '8 min', ''],
  estira: ['5RgiY6XoKeY', 'Estiramientos', '8 min', '']
};
// Cada letra tiene varias opciones que rotan por semanas. C es el día extra, sin correr y con poca carga de piernas.
const RC = [['torso'], ['espalda', 'corto'], ['silla'], ['suave']], RB = [['femorales', 'core'], ['femorales', 'plancha'], ['femorales', 'reto']];
const RUT = {
  aprender: { A: [['piernas0'], ['cuerpo0']], B: [['core0'], ['corto']], C: [['cuerpo1'], ['sentado']] },
  fuerza: { A: [['piernas', 'gemelos'], ['piernas2']], B: RB, C: RC },
  saltos: { A: [['piernas', 'saltos']], B: RB, C: RC },
  mantener: { A: [['piernas']], B: [['core'], ['corto'], ['plancha']], C: [['espalda'], ['sentado']] }
};
const semDe = d => plan.semanas.find(w => dia(w.ini) === lunes(d));
const extraDe = w => w?.extra ? { id: 'c' + w.extra, fecha: w.extra, d: dia(w.extra), fuerza: 'C', tipo: 'extra' } : null;
const ETAPA = { aprender: 'Etapa 1: aprender los movimientos.', fuerza: 'Etapa 2: ganar fuerza.', saltos: 'Etapa 3: fuerza con saltos suaves.', mantener: 'Mantener lo ganado, sin cansarte.' };
const video = k => `<a href="https://www.youtube.com/watch?v=${VID[k][0]}" target="_blank" rel="noopener noreferrer">${VID[k][1]}</a>`;
// Abrir en Brave: preferencia de este dispositivo, no de la cuenta. Un ordenador no tiene dirección para lanzarlo.
const MOVIL = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : '';
let conBrave = false; try { conBrave = localStorage.brave === '1'; } catch { }
const enBrave = k => {
  if (!conBrave || !MOVIL) return '';
  const u = `www.youtube.com/watch?v=${VID[k][0]}`, h = MOVIL === 'ios' ? 'brave://open-url?url=' + encodeURIComponent('https://' + u) : `intent://${u}#Intent;scheme=https;package=com.brave.browser;S.browser_fallback_url=${encodeURIComponent('https://' + u)};end`;
  return `<a class="btn brave" href="${h}">Abrir en Brave</a>`;
};
const ajusteBrave = () => MOVIL ? `<h2>Vídeos de fuerza</h2><p>${conBrave ? 'Junto a cada vídeo verás «Abrir en Brave».' : 'Si tienes Brave instalado, puedes abrir los vídeos en él.'} <span class="soft">Solo cambia en este móvil.</span></p><div><button data-a="brave">${conBrave ? 'Quitar el botón de Brave' : 'Mostrar «Abrir en Brave»'}</button></div>` : '';
function fuerzaDe(s, ef = s) {
  const c = datos.chequeos[s.fecha]; if (!s.fuerza || c && (c.dolor !== 'no' || c.alarma)) return null;
  const C = s.fuerza === 'C', w = semDe(s.d); if (C && c && (fisico(c) < 3 || mental(c) < 2.5)) return null;
  const f = Plan.fuerza(ef, w, datos); if (!f) return null;
  // El extra cuenta solo semanas con extra: si no, la descarga, cada cuatro semanas, saltaría siempre el mismo vídeo.
  const R = RUT[f.etapa][f.v], n = C ? plan.semanas.filter(x => x.w < w.w && !x.descarga).length : w.w;
  return { ...f, B: R[n % R.length].slice(0, f.corta && !C ? 1 : 2) };
}
// El vídeo se abre en la ventana, no en la página: así no se corta cuando la app se actualiza.
function dVideo(k, ses) {
  const [id, t, min, nota, fin] = VID[k];
  abre(`<div class="pila"><h2>${t}</h2><iframe class="lector" src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0${fin ? '&end=' + fin : ''}" title="Vídeo: ${t}, de Chuy Almada" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><p>${min}. ${nota}</p><p class="soft">Vídeo de Chuy Almada. Si no se ve aquí, <a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener noreferrer">ábrelo en YouTube</a>.</p>${enBrave(k)}</div>`, ses);
}
dlg.addEventListener('close', () => { if (!dlg.open && dlg.querySelector('iframe')) dlg.innerHTML = ''; });
// Orden del día, solo cuando hay fuerza
function vOrden(s, e, r) {
  const f = fuerzaDe(s, e), h = datos.fuerzas[s.fecha]; if (!f && !h || !e.km) return '';
  const li = (ok, t) => `<li${ok ? ' class="ok"' : ''}>${t}${ok ? ' <span aria-label="hecho">✓</span>' : ''}</li>`;
  return `<div class="res mente"><h2>Hoy: correr y fuerza</h2><ol class="fz">${li(datos.chequeos[s.fecha], 'Chequeo rápido')}${li(r?.hecho, `<strong>Corre</strong> ${num(e.km)} km`)}${li(h, `<strong>Después, fuerza</strong>${f ? `: ${f.B.map(k => VID[k][1].split(',')[0].toLowerCase()).join(' y ')}. <button class="txt" data-a="baja">Ver ${f.B.length > 1 ? 'los vídeos' : 'el vídeo'}</button>` : ''}`)}</ol></div>`;
}
function vFuerza(s, ef = s) {
  const hecha = datos.fuerzas[s.fecha], c = datos.chequeos[s.fecha];
  const C = s.fuerza === 'C';
  if (hecha) return `<div class="panel pila" id="fuerza"><p><strong>${C ? 'Día Chuy hecho' : 'Fuerza hecha'}:</strong> ${caraTxt(hecha.rpe)}.</p><div><button class="txt" data-a="fzQuita" data-i="${esc(s.fecha)}">Borrar registro de fuerza</button></div></div>`;
  if (!s.fuerza || s.d < hoy() - 6) return '';
  const f = fuerzaDe(s, ef);
  if (!f) return '<p class="soft">Hoy, sin fuerza: prioriza recuperarte.</p>';
  const futuro = s.d > hoy(), falta = s.d === hoy() && !c;
  return `<div class="panel pila" id="fuerza">${C ? `<h2>Día Chuy: solo ejercicio en casa</h2><p>Opcional y sin correr. Si prefieres descansar, no pierdes nada del plan.</p><div><button data-a="video" data-i="calienta" data-s="${esc(s.id)}">Primero, calienta: 8 min</button></div>` : '<h2>Fuerza: después de correr</h2><p>Primero corre, con las piernas frescas. Haz la fuerza justo al terminar o unas horas más tarde, pero el mismo día: así mañana descansas de verdad.</p>'}${falta ? '<p><strong>Antes, haz el chequeo.</strong> Si llegas cansado o con dolor, hoy no toca fuerza.</p>' : ''}${f.B.map((k, n) => `<div class="vid"><button data-a="video" data-i="${k}" data-s="${esc(s.id)}" aria-label="Ver el vídeo: ${VID[k][1]}"><img src="https://i.ytimg.com/vi/${VID[k][0]}/hqdefault.jpg" alt="" loading="lazy"><span class="play" aria-hidden="true">▶</span></button><div><strong>${f.B.length > 1 ? n + 1 + '. ' : ''}${VID[k][1]}</strong> · ${VID[k][2]}<br><span class="soft">${VID[k][3]}</span></div>${enBrave(k)}</div>`).join('')}<p class="soft">${C ? '' : `${ETAPA[f.etapa]} Si ya te has enfriado, empieza por el ${video('calienta').replace('>Cal', '>cal')}. `}Para si algo te duele.</p>${futuro || falta ? '' : `<div><p><strong>¿Hecha? Marca cuánto te costó</strong></p><div class="esc caras">${CARAS.map(x => `<button data-a="fz" data-i="${esc(s.fecha)}" data-v="${s.fuerza}" data-r="${x[0]}"><span class="emo" aria-hidden="true">${x[1]}</span><strong>${x[2]}</strong></button>`).join('')}</div></div>`}</div>`;
}

function chequeoForm() {
  return `<form id="fChequeo" class="panel pila"><h2>¿Cómo llegas hoy?</h2><p class="soft">Tarda menos de un minuto. Responde según lo que sientes ahora.</p>${ESC.slice(0, 3).map(e => escala(...e)).join('')}<hr style="width:100%;border:0;border-top:1px solid var(--line)">${ESC.slice(3).map(e => escala(...e)).join('')}
  ${opciones('dolor', '¿Te duele algo?', [['no', 'No'], ['leve', 'Molestia leve'], ['cambia', 'Me cambia la zancada']], 'no')}
  ${casilla('alarma', 'Tengo fiebre, dolor en el pecho, mareo o falta de aire anormal')}
  <button class="p">Ver mi sesión de hoy</button></form>`;
}

/* ---------- Vistas ---------- */
function vSubida() {
  const p = Plan.propone(datos.perfil, datos), i = iso(lunes(hoy())), v = datos.subidas[i];
  if (v?.r === 'si' && v.f > datos.perfil.inicio) return `<div class="panel pila"><p><strong>Has subido un poco de nivel.</strong> Se nota a partir de la semana que viene.</p><div><button class="txt" data-a="subeNo" data-i="${i}">Deshacer</button></div></div>`;
  return p ? `<div class="res mente pila"><h2>Te está resultando fácil 🙂</h2><p>Llevas tres semanas cumpliendo, con carreras fáciles y buenos chequeos. ¿Subimos un poco? La semana del ${fx(p.ini)} pasaría de ${num(p.antes)} a ${num(p.luego)} km.</p><p class="soft">La tirada larga mantiene su tope del 10 %. Si después te cuesta, el plan vuelve a frenarse.</p><div class="fila"><button class="p" data-a="subeSi" data-i="${p.id}">Subir un poco</button><button data-a="subeNo" data-i="${p.id}">Seguir igual</button></div></div>` : '';
}
const carreraTxt = () => `${esc(datos.perfil.carrera || 'Maratón')}, ${fx(datos.perfil.fecha, 1)}${datos.perfil.provisional ? ' (fecha provisional)' : ''}`;
// Aro de la semana: un tramo por carrera, con largo según sus km. Blanco, hecha; naranja, la de hoy.
function aro(S) {
  const km = kmSemana(S.ini), n = S.sesiones.length, hueco = 14, total = S.sesiones.reduce((a, s) => a + s.km, 0) || 1, util = 270 - hueco * Math.max(0, n - 1), hechas = S.sesiones.filter(s => datos.sesiones[s.id]?.hecho).length;
  const p = g => { const t = (g - 90) * Math.PI / 180; return `${(120 + 98 * Math.cos(t)).toFixed(1)} ${(112 + 98 * Math.sin(t)).toFixed(1)}`; }; let a = -135;
  const T = S.sesiones.map(s => { const z = a + Math.max(2, util * s.km / total), r = datos.sesiones[s.id], d = `<path d="M${p(a)}A98 98 0 ${z - a > 180 ? 1 : 0} 1 ${p(z)}" class="${r?.hecho ? 'si' : !r && s.d === hoy() ? 'hoy' : ''}"/>`; a = z + hueco; return d; }).join('');
  return `<svg class="aro" viewBox="0 0 240 196" role="img" aria-label="Esta semana: ${num(km)} de ${num(S.km)} km, ${hechas} de ${n} carreras hechas">${T}<text x="120" y="72" class="a1">Esta semana</text><text x="120" y="130" class="a2">${num(km)}</text><text x="120" y="156" class="a1">de ${num(S.km)} km</text></svg>`;
}
const trio = L => `<dl class="trio">${L.map(x => `<div><dd>${x[0]}</dd><dt>${x[1]}</dt></div>`).join('')}</dl>`;
function vHoy() {
  const H = hoy(), falta = dia(datos.perfil.fecha) - H, S = semActual();
  const cuenta = falta > 0 ? `Faltan ${falta} días` : falta === 0 ? 'Hoy corres tu maratón' : 'Tu maratón ya pasó';
  if (!S) return `<section class="hero"><h1>${cuenta}</h1><p>${carreraTxt()}</p></section><section class="band"><div class="pila">${vGarmin()}<h2>Preparación terminada</h2><p>Registra el resultado en Progreso. Para otra carrera, cambia la fecha en Ajustes.</p></div></section>`;
  const f = HOY(), s = S.sesiones.find(x => x.fecha === f), c = datos.chequeos[f], r = s && datos.sesiones[s.id];
  let izq; const ef = s && efectiva(s).s, fz = S.sesiones.filter(x => x.fuerza || datos.fuerzas[x.fecha]);
  const tit = falta === 0 ? cuenta : !s ? (S.extra === f ? 'Día Chuy' : 'Descanso') : r?.hecho ? `${num(r.km)} km hechos` : r ? 'Hoy no corriste' : ef.km ? `${esc(ef.nombre)}, ${num(ef.km)} km` : esc(ef.nombre);
  const hero = `<section class="hero"><div class="dos hoyH"><div><p class="dia">Hoy, ${DL[ds(H)].toLowerCase()} ${fx(f)}</p><h1>${tit}</h1></div>${aro(S)}${trio([[`${S.sesiones.filter(x => datos.sesiones[x.id]?.hecho).length} de ${S.sesiones.length}`, 'carreras'], ...(fz.length ? [[`${fz.filter(x => datos.fuerzas[x.fecha]).length} de ${fz.length}`, 'fuerza']] : []), ...(falta > 0 ? [[falta, falta === 1 ? 'día para el maratón' : 'días para el maratón']] : [])])}</div></section>`;
  if (s) {
    const e = efectiva(s);
    izq = vOrden(s, e.s, r) + (c || r ? `${e.a ? `<div class="res ${e.orig ? '' : e.a.nivel} pila"><h2>${e.orig ? 'Has elegido la sesión original' : e.a.titulo}</h2><p>${e.orig ? `Te recomendaba: ${esc(e.a.sesion.nombre).toLowerCase()}${e.a.sesion.km ? ` de ${num(e.a.sesion.km)} km` : ''}. Si a los 15 minutos vas peor de lo normal, cambia a la ajustada.` : e.a.por}</p><p class="soft">Físico ${num(e.a.F)} de 5 · Mental ${num(e.a.M)} de 5</p></div>` : ''}
      <div class="pila">${fichaSesion(e.s, r, true)}<div class="fila">${r ? `<button data-a="log" data-i="${s.id}">Editar registro</button>` : e.s.km ? `<button class="p" data-a="log" data-i="${s.id}">Registrar</button>` : `<button class="p" data-a="nohecha" data-i="${s.id}">Anotar descanso</button>`}
      ${e.a && !e.a.forzado && !r && e.a.nivel !== 'igual' ? `<button data-a="original">${e.orig ? 'Usar la ajustada' : `Hacer la original (${num(s.km)} km)`}</button>` : ''}${c && !r ? '<button class="txt" data-a="rechequeo">Repetir chequeo</button>' : ''}</div></div>${vFuerza(s, e.s)}`
      : `<div class="pila">${fichaSesion(s, null, true)}<p class="soft">Es lo previsto. Haz el chequeo para ajustarlo a tu estado.</p></div>${chequeoForm()}${vFuerza(s)}`);
  } else {
    const p = todas().find(x => x.d > H && !datos.sesiones[x.id]);
    const x = S.extra === f && extraDe(S);
    izq = (x ? vFuerza(x) : '') + `<div class="pila"><p>${x ? '' : 'El descanso también forma parte del plan.'}${p ? ` Próxima sesión: ${esc(p.nombre).toLowerCase()} de ${num(p.km)} km, el ${DL[ds(p.d)].toLowerCase()} ${fx(p.fecha)}.` : ''}</p><div class="fila"><button data-a="extra">Registrar una carrera</button></div><p class="soft">Opcional: ${video('estira').replace('>Est', '>est')} de Chuy Almada, 8 min.</p></div>` + (c ? `<div class="panel"><p>Chequeo hecho. Físico ${num(fisico(c))} de 5, mental ${num(mental(c))} de 5. Contará para ajustar la semana que viene.</p><button class="txt" data-a="rechequeo">Repetir chequeo</button></div>` : `<details${x ? ' open' : ''}><summary><span>Hacer el chequeo de hoy</span></summary>${chequeoForm()}</details>`);
  }
  izq = vGarmin() + vSubida() + izq;
  const J = { avanza: 'Avanza', mantiene: 'Se mantiene', baja: 'Baja' }[S.juicio.d], L0 = dia(S.ini);
  const tira = D.map((n, i) => { const g = S.extra && dia(S.extra) === L0 + i && !S.sesiones.some(q => q.d === L0 + i) && extraDe(S); if (g) { const h = datos.fuerzas[g.fecha]; return `<button data-a="ses" data-i="${g.id}" class="${L0 + i === H ? 'hoy ' : ''}${h ? 'ok' : ''}" aria-label="${DL[i]}: día Chuy, ${h ? 'hecho' : 'opcional'}">${n}<b>+</b>${h ? 'hecho' : 'Chuy'}</button>`; } const x = S.sesiones.find(q => q.d === L0 + i), y = x && datos.sesiones[x.id]; return `<button ${x ? `data-a="ses" data-i="${x.id}"` : 'disabled'} class="${L0 + i === H ? 'hoy ' : ''}${y?.hecho ? 'ok' : ''}" aria-label="${DL[i]}: ${x ? esc(x.nombre) + ', ' + num(x.km) + ' km' + (y?.hecho ? ', hecha' : '') : 'descanso'}">${n}<b>${x ? num(x.km) : '·'}</b>${y ? (y.hecho ? 'hecha' : 'no') : x ? 'km' : ''}</button>`; }).join('');
  const EV = { test: 'Esta semana toca test. Es tu evaluación para medir la mejora.', control: 'Esta semana toca control suave: mismo recorrido y mismo esfuerzo que otras veces.', hito: 'Esta semana hay una prueba larga: mide dónde estás.' }[S.ev];
  const rec = animos().filter(a => a.de !== yo && (a.para === yo || a.para === 'todos') && Date.now() - a.ts < 3 * 864e5)
    .concat(Object.values(muro.comentarios).filter(c => c.autor !== yo && muro.actos[c.acto]?.autor === yo && Date.now() - N(c.ts) < 3 * 864e5).map(c => ({ deN: nombreDe(c.autor), para: yo, ts: N(c.ts), txt: String(c.txt || '').slice(0, 280) }))).sort((a, b) => b.ts - a.ts).slice(0, 3);
  if (rec.length && equipo[yo]) izq = `<div class="panel"><h3>Te animan</h3><ul class="lista">${rec.map(filaAnimo).join('')}</ul></div>` + izq;
  return hero + `<section class="band"><div class="dos"><div class="pila">${izq}</div><div class="pila"><h2>Semana ${S.w + 1} de ${plan.K + 1}</h2><p><strong>${S.fase}${S.descarga ? ', semana de descarga' : ''}.</strong></p><div class="sem">${tira}</div><p><strong>${S.descarga ? 'Carga reducida' : J}:</strong> ${esc(S.juicio.por)}${S.descarga ? ' Aun así, toca una semana ligera para asimilar el trabajo.' : ''}</p>${EV ? `<p class="panel">${EV}</p>` : ''}<p class="soft"><strong>Para la cabeza:</strong> ${MENTE[S.w % MENTE.length]}</p></div></div></section>`;
}

const filaSes = x => { const r = datos.sesiones[x.id]; return `<li><button data-a="ses" data-i="${x.id}"><span class="soft">${D[ds(x.d)]} ${fx(x.fecha)}</span><span><strong>${esc(x.nombre)}</strong>${r ? (r.hecho ? ` · hechos ${num(r.km)} km` : ' · no hecha') : ''}${datos.fuerzas[x.fecha] ? ' · fuerza hecha' : x.fuerza ? ' <span class="soft">+ fuerza</span>' : ''}</span><span class="km">${num(x.km)} km</span></button></li>`; };
const filaExtra = x => `<li><button data-a="ses" data-i="${x.id}"><span class="soft">${D[ds(x.d)]} ${fx(x.fecha)}</span><span><strong>Día Chuy</strong>${datos.fuerzas[x.fecha] ? ' · hecho' : ' <span class="soft">opcional</span>'}</span><span class="km"></span></button></li>`;
function vPlan() {
  const act = lunes(hoy()), fs = []; plan.semanas.forEach(s => { if (fs.at(-1)?.f !== s.fase) fs.push({ f: s.fase, s: [] }); fs.at(-1).s.push(s); });
  const QUE = { Base: 'Crear el hábito y correr suave.', '10 km': 'Ganar velocidad con series cortas.', 'Media maratón': 'Sostener ritmos exigentes durante más tiempo.', 'Consolidación': 'Mantener la forma sin desgaste antes del bloque final.', 'Maratón': 'Tiradas largas y ritmo de carrera.', Afinamiento: 'Bajar la carga para llegar descansado.' };
  const ex = Object.entries(datos.sesiones).filter(([id]) => !todas().some(s => s.id === id)).sort((a, b) => a[1].fecha < b[1].fecha ? 1 : -1);
  return `<section class="hero"><h1>Plan</h1><p>${carreraTxt()}</p><svg id="terreno" role="img" aria-label="Kilómetros previstos por semana hasta el maratón"></svg><p class="lee" id="terLee"></p></section><section class="band"><div class="pila"><p>${plan.K + 1} semanas. Las próximas son una previsión: cambian según lo que registres.</p>${plan.maxLarga < 25 ? `<p class="panel"><strong>Ojo:</strong> con tu ritmo actual, la tirada más larga antes de la carrera sería de ${num(plan.maxLarga)} km. Es poco para un maratón. Valora una fecha posterior o más días de entrenamiento.</p>` : `<p class="soft">Tirada más larga prevista: ${num(plan.maxLarga)} km.</p>`}</div></section>`
    + fs.map(f => `<section class="band" style="padding-block:14px"><div><h2>${f.f}</h2><p class="soft" style="margin-bottom:10px">${QUE[f.f]} ${f.s.length === 1 ? '1 semana' : f.s.length + ' semanas'}.</p>${f.s.map(s => { const L = dia(s.ini), a = L === act; return `<details id="s${s.w}" ${a ? 'open' : ''}><summary><span>Semana ${s.w + 1} <span class="soft">${fx(s.ini, 1)}</span></span>${a ? '<span class="tag h">Actual</span>' : ''}${s.ev ? `<span class="tag b">${{ test: 'Test', control: 'Control', hito: 'Prueba' }[s.ev]}</span>` : ''}${s.descarga ? '<span class="soft">Descarga</span>' : ''}<span class="km">${L <= act ? num(kmSemana(s.ini)) + ' / ' : ''}${num(s.km)} km</span></summary><p class="soft" style="padding-bottom:8px">${esc(s.juicio.por)}</p><ul class="lista">${[...s.sesiones, extraDe(s)].filter(Boolean).sort((a, b) => a.d - b.d).map(x => x.tipo === 'extra' ? filaExtra(x) : filaSes(x)).join('')}</ul></details>`; }).join('')}</div></section>`).join('')
    + `<section class="band"><div class="pila"><h2>Otras carreras</h2>${ex.length ? `<ul class="lista">${ex.map(([id, r]) => `<li><button data-a="${r.hecho ? 'ses' : 'log'}" data-i="${esc(id)}"><span class="soft">${fx(r.fecha)}</span><strong>${r.hecho ? 'Carrera' : 'No hecha'}</strong><span class="km">${num(r.km)} km</span></button></li>`).join('')}</ul>` : '<p class="soft">Aquí verás lo que corras fuera del plan.</p>'}<div><button data-a="extra">Registrar una carrera</button></div></div></section>`;
}

const graf = (id, t, nota, ley = '') => `<div class="graf pila" id="${id}"><h3>${t}</h3>${ley}<svg role="img" aria-label="${t}"></svg><p class="lee"></p><p class="soft">${nota}</p></div>`;
const vacio = (t, n) => `<div class="panel pila"><h3>${t}</h3><p class="soft">${n}</p></div>`;
function serieAnimo() { const g = {}; for (const [f, c] of Object.entries(datos.chequeos)) (g[lunes(dia(f))] ??= []).push(c); return Object.entries(g).map(([x, a]) => ({ x: +x, F: media(a.map(fisico)), M: media(a.map(mental)) })).sort((a, b) => a.x - b.x); }
function serieSuave() { const g = {}; for (const r of Object.values(datos.sesiones)) if (r.hecho && r.km && r.min && ['rodaje', 'control', 'larga'].includes(r.tipo) && r.rpe < 5) (g[lunes(dia(r.fecha))] ??= []).push(r); return Object.entries(g).map(([x, a]) => ({ x: +x, v: a.reduce((s, r) => s + r.min, 0) * 60 / a.reduce((s, r) => s + r.km, 0) })).sort((a, b) => a.x - b.x); }
const semHechas = () => plan.semanas.filter(s => dia(s.ini) <= lunes(hoy()) && s.sesiones.length).slice(-16).map(s => ({ ini: s.ini, plan: s.km, hecho: kmSemana(s.ini) }));
// Totales por periodo. per: qué se mira; atr: cuántos periodos hacia atrás.
let per = 'mes', atr = 0;
const corridas = () => Object.entries(datos.sesiones).filter(([, r]) => r.hecho && r.km > 0).map(([id, r]) => ({ id, ...r, d: dia(r.fecha) })).sort((a, b) => b.d - a.d || (a.id < b.id ? 1 : -1));
function periodo(R, n = atr) {
  const H = hoy(), [y, m] = HOY().split('-').map(Number), mes = (Y, M) => { const t = Y * 12 + M - 1; return dia(`${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}-01`); }; // M puede salirse de 1–12
  if (per === 'sem') { const L = lunes(H) - 7 * n; return { t: n === 0 ? 'Esta semana' : `Semana del ${fx(iso(L), 1)}`, a: L, z: L + 7, B: D.map((x, i) => [x, L + i, L + i + 1]) }; }
  if (per === 'mes') {
    const a = mes(y, m - n), z = mes(y, m - n + 1), B = []; for (let L = a; L < z; L = lunes(L) + 7) { const e = Math.min(lunes(L) + 7, z); B.push([e - L > 1 ? `${L - a + 1}–${e - a}` : `${e - a}`, L, e]); }
    const [Y, M] = iso(a).split('-').map(Number); return { t: `${MES[M - 1]} de ${Y}`, a, z, B };
  }
  if (per === 'ano') return { t: String(y - n), a: mes(y - n, 1), z: mes(y - n + 1, 1), B: ME.map((x, i) => [x, mes(y - n, i + 1), mes(y - n, i + 2)]) };
  const p = R.length ? +R.at(-1).fecha.slice(0, 4) : y; return { t: 'Desde el principio', a: -Infinity, z: Infinity, B: Array.from({ length: y - p + 1 }, (_, i) => [String(p + i), mes(p + i, 1), mes(p + i + 1, 1)]) };
}
const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const filaCor = r => { const s = todas().find(x => x.id === r.id); return `<li><button data-a="ses" data-i="${esc(r.id)}"><span class="soft">${fx(r.fecha)}</span><span><strong>${s ? esc(s.nombre) : 'Carrera'}</strong><br><span class="soft">${r.min > 0 ? `${hms(r.min * 60)} · ${ritmo(r.min * 60 / r.km)}` : 'sin tiempo'}${r.rpe ? ` · ${CARAS[r.rpe < 5 ? 0 : r.rpe < 7.5 ? 1 : 2][1]}` : ''}</span></span><span class="km">${kmTxt(r.km)} km</span></button></li>`; };
function vTotales() {
  const R = corridas(), P = periodo(R), en = (a, z) => R.filter(r => r.d >= a && r.d < z), suma = (L, k) => L.reduce((s, r) => s + (+r[k] || 0), 0);
  const X = en(P.a, P.z), T = X.filter(r => r.min > 0), km = suma(X, 'km'), min = suma(T, 'min'), V = P.B.map(b => [b[0], suma(en(b[1], b[2]), 'km')]), top = Math.max(...V.map(v => v[1]), 1);
  const hayAntes = per !== 'todo' && R.some(r => r.d < P.a);
  return `<section class="band"><div class="pila"><h1>Progreso</h1><div class="seg" role="group" aria-label="Periodo">${[['sem', 'Semana'], ['mes', 'Mes'], ['ano', 'Año'], ['todo', 'Todo']].map(x => `<button data-a="per" data-i="${x[0]}" aria-pressed="${per === x[0]}">${x[1]}</button>`).join('')}</div>
  <div class="dos"><div class="pila"><div class="paso"><h2>${P.t}</h2>${per === 'todo' ? '' : `<button data-a="paso" data-i="1" aria-label="Periodo anterior" ${hayAntes ? '' : 'disabled'}>‹</button><button data-a="paso" data-i="-1" aria-label="Periodo siguiente" ${atr ? '' : 'disabled'}>›</button>`}</div>
  <div class="grande">${num(km)} <small>km</small></div>${trio([[X.length, X.length === 1 ? 'carrera' : 'carreras'], [min ? hms(min * 60 / suma(T, 'km')) : '–', 'ritmo por km'], [min ? hms(min * 60) : '–', 'tiempo']])}
  <div class="cols" role="img" aria-label="Kilómetros: ${V.map(v => `${v[0]}, ${num(v[1])}`).join('; ')}">${V.map(v => `<div><span>${v[1] ? num(v[1], V.length > 7 ? 0 : 1) : ''}</span><i style="height:${(v[1] / top * 120).toFixed(0)}px"></i><small>${v[0]}</small></div>`).join('')}</div></div>
  <div class="pila"><h2>Últimas carreras</h2>${R.length ? `<ul class="lista">${R.slice(0, 4).map(filaCor).join('')}</ul>${R.length > 4 ? `<details id="todasCor"><summary><span>Ver las ${R.length - 4} anteriores</span></summary><ul class="lista">${R.slice(4).map(filaCor).join('')}</ul></details>` : ''}` : '<p class="soft">Aquí verás tus carreras cuando registres la primera.</p>'}</div></div></div></section>`;
}
function vProgreso() {
  const T = tests(), u = T.at(-1), p = T[0], prox = plan.semanas.find(s => s.ev && dia(s.ini) + 6 >= hoy());
  let cab = '<h2>Evaluaciones</h2>';
  if (T.length > 1) { const d = p.cinco - u.cinco; cab = `<h2>${Math.abs(d) < 5 ? 'Te mantienes igual que al empezar' : d > 0 ? `Corres 5 km ${hms(d)} más rápido` : `Tu 5 km está ${hms(-d)} más lento`}</h2><p class="soft">Comparado con tu primera evaluación, ${fx(p.fecha, 1)}. Un solo test puede variar por calor, sueño o recorrido.</p>`; }
  const rango = u ? `<div class="panel pila"><h3>Estimación de maratón hoy</h3><div class="grande" style="font-size:44px">${hm(riegel(u.seg, u.km, 42.195))} – ${hm(riegel(u.seg, u.km, 42.195, 1.15))}</div><p class="soft">Parte de tu último test (${num(u.km)} km en ${hms(u.seg)}) y supone que completas la preparación. El extremo rápido usa la fórmula de Riegel, que en un estudio dio tiempos al menos 10 minutos demasiado rápidos a la mitad de los corredores.</p></div>` : vacio('Falta tu punto de partida', 'Corre 2, 3 o 5 km a buen ritmo y anota el tiempo. Con el segundo test verás tu mejora.');
  const A = serieAnimo(), V = serieSuave(), W = semHechas();
  return vTotales() + `<section class="band"><div class="pila">${cab}</div></section><section class="band" style="padding-top:0"><div class="dos"><div class="pila">${rango}${T.length ? graf('gTest', 'Tiempo equivalente en 5 km', 'Más abajo es más rápido.') : ''}</div>
  <form id="fTest" class="panel pila"><h2>Anotar evaluación</h2><p>${prox ? `Próxima: semana del ${fx(prox.ini, 1)}, ${{ test: 'test de velocidad', control: 'control suave', hito: 'prueba larga' }[prox.ev]}.` : ''} Repite siempre que puedas el mismo recorrido.</p><div class="campos">${campo('tFecha', 'Fecha', '', `type="date" max="${HOY()}"`, 'vacía = hoy')}${campo('tKm', 'Distancia (km)', '', 'inputmode="decimal" placeholder="5"')}${campo('tTiempo', 'Tiempo', '', 'placeholder="28:30"', 'min:seg')}${campo('tFc', 'Pulso medio', '', 'inputmode="numeric"', 'opcional')}${campo('tReposo', 'Pulso en reposo', '', 'inputmode="numeric"', 'opcional')}</div>${escala('tConf', '¿Cuánto confías en terminar el maratón?', 'Nada', 'Del todo')}<button class="p">Guardar evaluación</button></form></div></section>
  <section class="band"><div class="dos" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))">
  ${W.length ? graf('gKm', 'Kilómetros por semana', 'Cumplir la mayoría de las semanas importa más que clavar una.', '<div class="ley"><span><i style="background:var(--blue)"></i>Hechos</span><span><i style="background:var(--hot);height:4px;vertical-align:4px"></i>Previstos</span></div>') : ''}
  ${A.length ? graf('gAni', 'Estado físico y mental', 'Media semanal de tus chequeos, de 1 a 5.', '<div class="ley"><span><i style="background:var(--blue)"></i>Físico</span><span><i style="background:var(--hot)"></i>Mental</span></div>') : vacio('Estado físico y mental', 'Aparecerá con tu primer chequeo.')}
  ${V.length ? graf('gSua', 'Ritmo en carreras suaves', 'Solo carreras marcadas 🙂. Si el ritmo baja y te sigue resultando fácil, tu resistencia mejora.') : vacio('Ritmo en carreras suaves', 'Aparecerá cuando registres carreras suaves marcadas 🙂.')}</div></section>
  ${T.length ? `<section class="band"><div class="pila"><h2>Historial de evaluaciones</h2><div class="scroll"><table><thead><tr><th>Fecha</th><th>Prueba</th><th>5 km equiv.</th><th>Pulso</th><th>Confianza</th><th></th></tr></thead><tbody>${[...T].reverse().map(t => `<tr><td>${fx(t.fecha, 1)}</td><td>${num(t.km)} km en ${hms(t.seg)}</td><td>${hms(t.cinco)}</td><td>${esc(t.fc || '–')}</td><td>${t.conf ? t.conf + '/5' : '–'}</td><td><button class="txt" data-a="borraTest" data-i="${esc(t.id)}">Borrar</button></td></tr>`).join('')}</tbody></table></div></div></section>` : ''}`;
}

function perfilForm(nuevo) {
  const p = datos.perfil || {}, v = Object.values(datos.sesiones).filter(r => r.hecho && hoy() - dia(r.fecha) < 28 && dia(r.fecha) <= hoy());
  const mes = Object.values(datos.sesiones).some(r => r.hecho && hoy() - dia(r.fecha) >= 28);   // menos de un mes de registros no da una media fiable
  const km = mes ? num(v.reduce((a, r) => a + r.km, 0) / 4) : p.km ?? '', lg = mes ? Math.max(0, ...v.map(r => r.km)) : v.length ? Math.max(p.larga || 0, ...v.map(r => r.km)) : p.larga ?? '';
  const dias = borr.dias ?? p.dias ?? [];
  return `<form id="fPerfil" class="panel pila"><h2>${nuevo ? 'Tu punto de partida' : 'Tu carrera y tu nivel'}</h2>
  <div class="campos">${campo('carrera', 'Carrera', p.carrera || '', 'placeholder="Nombre o ciudad"', 'opcional')}${campo('fecha', 'Fecha', p.fecha || '', 'type="date" required min="' + iso(hoy() + 84) + '" max="2029-12-31"')}</div>
  <div class="fila"><span class="soft">¿Aún no la has elegido?</span><button type="button" data-a="fecha" data-i="2028-04-09">Primavera de 2028</button><button type="button" data-a="fecha" data-i="2028-10-15">Otoño de 2028</button></div>
  ${casilla('provisional', 'La fecha es provisional', p.provisional)}
  <div class="campos">${campo('km', 'Km por semana', km, 'inputmode="decimal" required', 'media del último mes')}${campo('larga', 'Carrera más larga (km)', lg, 'inputmode="decimal" required', 'últimos 30 días')}</div>
  <p class="soft">Si no estás corriendo, pon 0 en las dos.</p>
  ${casilla('seguido', 'Puedo correr 30 minutos seguidos sin parar', p.seguido)}
  <fieldset><legend>Días para correr <span class="soft">elige de 3 a 5</span></legend><div class="ops">${D.map((d, i) => `<label><input type="checkbox" id="dia-${i}" name="dias" value="${i}" ${dias.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></fieldset>
  ${opciones('diaLargo', 'Día de la tirada larga', D.map((d, i) => [i, d]), p.diaLargo)}
  ${casilla('salud', 'No tengo enfermedades cardiacas, dolor en el pecho al esforzarme ni una lesión activa; si los tengo, lo consultaré con un médico antes de empezar', p.salud)}
  ${nuevo ? casilla('consiente', 'Acepto que la app guarde mis datos de entrenamiento y de estado físico y mental para ajustar mi plan. Puedo borrarlos cuando quiera') + '<p class="soft">Se guardan en Firebase (Google). Tu equipo solo ve lo que publiques y tu resumen semanal; quien administra la app tiene acceso técnico a la base de datos.</p>' : ''}
  <p id="fErr" role="alert" style="color:var(--hot);font-weight:600"></p>
  <button class="p">${nuevo ? 'Crear mi plan' : 'Recalcular desde hoy'}</button>${nuevo ? '' : '<p class="soft">Lo que ya registraste se conserva.</p>'}</form>`;
}
const BASES = [['Fuerza', 'Una revisión de 31 estudios encontró que las cargas altas y los saltos mejoran la economía de carrera, con certeza de moderada a baja. Con cargas ligeras no vio un beneficio claro: por eso la rutina se va endureciendo. Que evite lesiones en corredores no está demostrado.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11052887'], ['Tope de distancia', 'Ninguna carrera del plan supera en más de un 10 % la más larga de tus últimos 30 días, salvo el maratón. En un estudio con unos 5200 corredores, pasar de ahí se asoció con más lesiones. Por debajo del 10 % tampoco hay riesgo cero.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110'], ['Percepción del estado', 'Una revisión de 56 estudios encontró que cómo se siente el deportista refleja la carga con más sensibilidad que las medidas objetivas.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4789708'], ['Cansancio mental', 'Empeora la resistencia sobre todo porque el esfuerzo se percibe mayor. Por eso, con el cuerpo bien y la cabeza cansada, se quitan los objetivos de ritmo antes que los kilómetros.', 'https://pubmed.ncbi.nlm.nih.gov/28044281/'], ['Estimación de maratón', 'La fórmula de Riegel fue demasiado optimista para la mitad de los corredores populares. Por eso ves un rango.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509']];
const traer = () => `<details><summary><span>Traer datos de otra copia</span></summary><form id="fTraer" class="pila" style="padding-bottom:16px"><label for="copia">Pega aquí el texto de «Copiar mis datos»<textarea id="copia" rows="4" required></textarea></label><p class="soft">Se añade a lo que tengas. Tu plan pasa a ser el de la copia. Al traerla, aceptas que la app guarde esos datos.</p><button class="p">Traer datos</button></form></details>`;
const vAjustes = () => `<section class="band"><div class="pila"><h1>Ajustes</h1></div></section><section class="band" style="padding-top:0"><div class="dos">${perfilForm(false)}<div class="pila"><h2>En qué se basa</h2>${BASES.map(b => `<div><h3>${b[0]}</h3><p>${b[1]} <a href="${b[2]}">Ver estudio</a></p></div>`).join('')}<p class="soft">Los umbrales del chequeo, el reparto semanal y las fases son reglas prácticas de esta app, no una pauta médica validada.</p>${garminEst ? `<h2>Garmin</h2><p>${esc(avisoGarmin() || 'Conectado. Tus carreras llegan solas.')} <span class="soft">Última revisión: ${cuando(N(garminEst.ts))}.</span></p>` : ''}${ajusteBrave()}<h2>Copia de seguridad</h2><p>Copia todos tus datos como texto para guardarlos donde quieras.</p><div><button data-a="copia">Copiar mis datos</button></div>${traer()}<h2>Cuenta</h2><p>${esc(usuario?.correo || '')}</p><p class="soft">Tus datos: se guardan en Firebase (Google). Tu equipo solo ve lo que publiques y tu resumen semanal; quien administra la app tiene acceso técnico a la base de datos.</p><div class="fila"><button data-a="sal">Cerrar sesión</button><button class="mal" data-a="dBorra">Borrar mi cuenta</button></div></div></div></section>`;

/* ---------- Diálogos ---------- */
function abre(h, ses) { dlg.innerHTML = `<button type="button" class="atras" data-a="${ses ? 'ses' : 'cierra'}" data-i="${esc(ses || '')}" aria-label="Volver">←</button>` + h; dlg.scrollTop = 0; if (!dlg.open) dlg.showModal(); }
// Recorrido de una carrera propia: el guardado con ella, el publicado o el que trajo Garmin
const garminDe = r => garmin[r.g] || Object.values(garmin).find(g => g.fecha === r.fecha && Math.abs(g.km - r.km) < .2);
const rutaDe = r => r.ruta || r.muro?.ruta || garminDe(r)?.ruta || '';
// Pulso que trae Garmin. Zonas: las de su cuenta el día en que se pasó la carrera. Solo lo ve su dueño.
const lista5 = (t, n) => { const v = typeof t === 'string' ? t.split(',').map(Number) : []; return v.length === n && v.every(x => Number.isFinite(x) && x >= 0) ? v : null; };
function vPulso(r) {
  const g = garminDe(r), fc = Math.round(N(g?.fc)); if (!(fc > 30 && fc < 250)) return '';
  const Z = lista5(g.fcZonas, 6) || Object.values(garmin).map(x => lista5(x.fcZonas, 6)).find(Boolean), T = lista5(g.fcSeg, 5), tot = T ? T.reduce((a, b) => a + b, 0) : 0, max = Math.round(N(g.fcMax)), z = Z ? Z.slice(0, 5).filter(x => fc >= x).length : 0;
  const p = a => { const t = (a - 90) * Math.PI / 180; return [(120 + 98 * Math.cos(t)).toFixed(1), (112 + 98 * Math.sin(t)).toFixed(1)]; }, ini = n => -135 + n * 56.8, LAR = 42.8;
  const pos = !Z ? 0 : z ? ini(z - 1) + LAR * Math.min(1, (fc - Z[z - 1]) / Math.max(1, Z[z] - Z[z - 1])) : ini(0), m = p(pos);
  return `<div class="panel pila"><h3>Pulso</h3><svg class="aro fc" viewBox="0 0 240 196" role="img" aria-label="Pulso medio ${fc}${Z ? z ? `, zona ${z} de 5` : ', por debajo de la zona 1' : ''}">${Z ? [1, 2, 3, 4, 5].map(n => `<path d="M${p(ini(n - 1)).join(' ')}A98 98 0 0 1 ${p(ini(n - 1) + LAR).join(' ')}" class="z${n}${n === z ? ' si' : ''}"/>`).join('') + `<circle cx="${m[0]}" cy="${m[1]}" r="9"/>` : ''}<text x="120" y="72" class="a1">${Z ? z ? 'Zona ' + z : 'Bajo la zona 1' : 'Pulso medio'}</text><text x="120" y="130" class="a2">${fc}</text><text x="120" y="156" class="a1">${Z ? 'pulso medio' : 'por minuto'}</text></svg>
  ${max ? `<p style="text-align:center">Pulso más alto: <strong>${max}</strong></p>` : ''}${tot ? `<div class="zonas">${T.map((s, i) => `<span>Zona ${i + 1}${Z ? `<small>${i === 4 ? `desde ${Z[4]}` : `${Z[i]}–${Z[i + 1] - 1}`}</small>` : ''}</span><i><b class="z${i + 1}" style="width:${(s / tot * 100).toFixed(1)}%"></b></i><span>${hms(s)}</span>`).join('')}</div><p class="soft">${Math.round((T[0] + T[1]) / tot * 100)} % del tiempo en las zonas 1 y 2, las más suaves.${Z ? ` Son tus zonas de Garmin, con un pulso máximo de ${Z[5]}. Si ese máximo no es el tuyo, corrígelo en Garmin.` : ''}</p>` : ''}</div>`;
}
const kmTxt = x => String(+(+x).toFixed(2)).replace('.', ',');
function dCarrera(id, s, r) {
  const aid = `${yo}_${id}`, pub = eqEstado === 'ok' && muro.actos[aid], nB = pub ? deActo('bravos', aid).length : 0, nC = pub ? deActo('comentarios', aid).length : 0, km = r.kmPlan ?? s?.km, pct = km ? Math.round(r.km / km * 100) : 0;
  abre(`<div class="pila"><div><p class="soft">${DL[ds(dia(r.fecha))]} ${fx(r.fecha, 1)}</p><h2>${s ? esc(s.nombre) : 'Carrera'}</h2></div>${trazo(rutaDe(r))}
  <div class="grande">${kmTxt(r.km)} <small>km</small></div>${trio([[r.min > 0 ? hms(r.min * 60) : '–', 'tiempo'], [r.min > 0 ? hms(r.min * 60 / r.km) : '–', 'ritmo por km'], ...(r.rpe ? [[`<span aria-hidden="true">${carita(r.rpe)[1]}</span>`, carita(r.rpe)[2].toLowerCase()]] : [])])}
  ${vPulso(r)}${km ? `<div class="panel pila"><div class="fila" style="justify-content:space-between"><strong>Frente al plan</strong><span>${kmTxt(r.km)} de ${num(km)} km</span></div><div class="barra"><i style="width:${Math.min(100, pct)}%"></i></div><p class="soft">${pct > 105 ? `Hiciste un ${pct - 100} % más de lo previsto.` : pct >= 90 ? 'Hiciste lo previsto.' : `Hiciste el ${pct} % de lo previsto.`}</p></div>` : ''}
  ${r.nota ? `<div><h3>Tu nota</h3><p style="white-space:pre-line;overflow-wrap:anywhere">${esc(r.nota)}</p></div>` : ''}${pub ? `<div class="fila"><span>${nB} ${nB === 1 ? 'bravo' : 'bravos'} · ${nC} ${nC === 1 ? 'comentario' : 'comentarios'}</span><button class="txt" data-a="alMuro" data-i="${esc(aid)}">Ver en el muro</button></div>` : ''}
  <div><button data-a="log" data-i="${esc(id)}">Editar registro</button></div>${s ? vFuerza(s, efectiva(s).s) : ''}</div>`);
}
function dSesion(id) {
  if (id[0] === 'c') { const x = extraDe(semDe(dia(id.slice(1)))); if (x?.id === id) abre(`<div class="pila"><p class="soft">${DL[ds(x.d)]} ${fx(x.fecha, 1)}</p>${vFuerza(x) || '<h2>Día Chuy</h2><p>Era opcional y ya pasó.</p>'}</div>`); return; }
  const s = todas().find(x => x.id === id), r = datos.sesiones[id]; if (r?.hecho && r.km > 0) return dCarrera(id, s, r); if (!s) return;
  const L = lunes(dia(s.id)), ocup = plan.semanas.find(w => dia(w.ini) === L).sesiones.map(x => x.d), libres = [0, 1, 2, 3, 4, 5, 6].map(i => L + i).filter(d => !ocup.includes(d) && d >= hoy());
  abre(`<div class="pila"><p class="soft">${DL[ds(s.d)]} ${fx(s.fecha, 1)}${s.movida ? ', movida' : ''}</p>${fichaSesion(s, r)}${vFuerza(s, efectiva(s).s)}<div class="fila">${s.d <= hoy() ? `<button class="p" data-a="log" data-i="${id}">${r ? 'Editar registro' : 'Registrar'}</button>${r ? '' : `<button data-a="nohecha" data-i="${id}">No la hice</button>`}` : ''}</div>${!r && libres.length && s.tipo !== 'carrera' ? `<div><p><strong>Mover a otro día de la semana</strong></p><div class="ops">${libres.map(d => `<button data-a="mueve" data-i="${id}" data-d="${iso(d)}">${D[ds(d)]} ${fx(iso(d))}</button>`).join('')}</div></div>` : ''}</div>`);
}
function dLog(id, gid) {
  const g = gid && garmin[gid];
  const extra = id === 'nueva', r = datos.sesiones[id], s = todas().find(x => x.id === id), e = s && efectiva(s).s;
  const b = r?.hecho ? r : {}; borr.lFecha = r?.fecha || s?.fecha || ''; borr.lKm = b.km !== undefined ? num(b.km, 2) : ''; borr.lTiempo = b.min ? hms(b.min * 60) : ''; borr.lRpe = b.rpe || ''; borr.lNota = b.nota || '';
  const conMuro = eqEstado === 'ok' && !muroMal, pub = r?.muro && r.muro.c === miEq?.codigo ? r.muro : null; borr.lMuro = r?.hecho ? !!pub : true; borr.lTxt = pub?.txt || ''; rutas.l = r?.hecho && rutaDe(r) || null; borr.lRuta = !!pub?.ruta;
  if (g) { borr.lFecha = g.fecha; borr.lKm = num(g.km, 2); borr.lTiempo = hms(g.seg); borr.lMuro = false; rutas.l = g.ruta || null; }
  abre(`<form id="fLog" data-i="${esc(id)}" ${extra ? 'data-nueva="1"' : ''} ${g ? `data-g="${esc(gid)}"` : ''} class="pila"><h2>${extra ? 'Registrar una carrera' : 'Registrar ' + esc((s?.nombre || 'carrera').toLowerCase())}</h2>${e?.km ? `<p class="soft">Previsto: ${num(e.km)} km</p>` : ''}${g ? '<p class="soft">Datos de Garmin. Solo falta el esfuerzo.</p>' : deReloj('lArch')}<div class="campos">${campo('lFecha', 'Fecha', '', `type="date" max="${HOY()}"`, extra ? 'vacía = hoy' : '')}${campo('lKm', 'Distancia (km)', '', 'inputmode="decimal" required')}${campo('lTiempo', 'Tiempo', '', 'required placeholder="42:10"', 'min:seg')}</div>
  <fieldset><legend>¿Cuánto te costó?</legend><div class="esc caras">${CARAS.map(c => { const si = borr.lRpe && carita(borr.lRpe) === c; return `<label><input type="radio" id="lRpe-${c[0]}" name="lRpe" value="${si ? borr.lRpe : c[0]}" ${si ? 'checked' : ''}><span class="emo" aria-hidden="true">${c[1]}</span><strong>${c[2]}</strong><small>${c[3]}</small></label>`; }).join('')}</div></fieldset>
  ${conMuro ? `<div class="panel pila">${casilla('lMuro', 'Publicar en el muro del equipo: distancia, tiempo y ritmo')}${campo('lTxt', 'Cuéntalo al equipo', '', 'maxlength="280" autocomplete="off"', 'opcional')}<div class="pila verRuta">${verRuta('l')}</div></div>` : ''}
  <label for="lNota">Nota <span class="soft">opcional, solo la ves tú</span><textarea id="lNota" name="lNota" rows="2">${esc(borr.lNota)}</textarea></label><p id="fErr" role="alert" style="color:var(--hot);font-weight:600"></p><div class="fila"><button class="p">Guardar</button><button type="button" data-a="cierra">Cancelar</button>${r ? `<button type="button" class="mal" data-a="borraLog" data-i="${esc(id)}">Borrar registro</button>` : ''}</div></form>`);
}

/* ---------- Pintado ---------- */
const VISTAS = { hoy: vHoy, plan: vPlan, progreso: vProgreso, equipo: vEquipo, ajustes: vAjustes };
let ultima = '';
function pinta(forzar) {
  if (!listo) return;
  const a = document.activeElement;
  if (!forzar && a && app.contains(a) && a.matches('input:not([type=radio],[type=checkbox]),textarea,select')) { pend = true; return; }
  pend = false;
  if (!datos.perfil) { plan = null; $('#nav').hidden = true; app.innerHTML = `<section class="hero"><h1>Prepara tu maratón de 2028</h1><p>Cuéntame de dónde partes. El plan se ajustará a tu cuerpo, a tu cabeza y a lo que vayas mejorando.</p></section><section class="band"><div style="max-width:680px" class="pila">${perfilForm(true)}${traer()}<div><button class="txt" data-a="sal">Cerrar sesión</button></div></div></section>`; return; }
  plan = Plan.genera(datos.perfil, datos);
  const v = VISTAS[location.hash.slice(1)] ? location.hash.slice(1) : 'hoy', ab = v === ultima ? [...app.querySelectorAll('details')].map(d => [d.id, d.open]) : [];
  app.innerHTML = VISTAS[v](); $('#nav').hidden = false;
  if (v === ultima) { const ds = [...app.querySelectorAll('details')]; ab.forEach(([id, o], i) => { const d = id ? document.getElementById(id) : ds[i]; if (d) d.open = o; }); } else scrollTo(0, 0);
  ultima = v; document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  dibuja();
}
function dibuja() {
  if (!plan) return;
  if ($('#terreno')) terreno($('#terreno'));
  if ($('#gTest')) lineas($('#gTest'), [{ color: 'var(--blue)', pts: tests().map(t => ({ x: dia(t.fecha), v: t.cinco, t: hms(t.cinco) })) }], { fmt: hms });
  if ($('#gKm')) barras($('#gKm'), semHechas());
  if ($('#gAni')) { const A = serieAnimo(); lineas($('#gAni'), [{ nombre: 'Físico', color: 'var(--blue)', pts: A.map(p => ({ x: p.x, v: p.F, t: num(p.F) })) }, { nombre: 'Mental', color: 'var(--hot)', pts: A.map(p => ({ x: p.x, v: p.M, t: num(p.M) })) }], { fmt: v => num(v), min: 1, max: 5 }); }
  if ($('#gSua')) lineas($('#gSua'), [{ color: 'var(--blue)', pts: serieSuave().map(p => ({ ...p, t: ritmo(p.v) })) }], { fmt: hms });
}
let ancho = innerWidth; addEventListener('resize', () => { if (innerWidth !== ancho) { ancho = innerWidth; dibuja(); } });
addEventListener('hashchange', () => pinta(true));
addEventListener('focusout', () => setTimeout(() => pend && pinta(), 50));
// Cambio de día con la app abierta
let diaVisto = hoy(); document.addEventListener('visibilitychange', () => { if (!document.hidden && hoy() !== diaVisto) { diaVisto = hoy(); pinta(); } });

/* ---------- Eventos ---------- */
document.addEventListener('input', e => { const t = e.target; if (!t.name) return; if (t.name === 'dias') borr.dias = [...document.querySelectorAll('[name=dias]:checked')].map(x => +x.value); else borr[t.name] = t.type === 'checkbox' ? t.checked : t.value; });
const olvida = n => n.forEach(k => delete borr[k]);
const err = t => { const e = [...document.querySelectorAll('#fErr')].at(-1); if (e) { e.textContent = t; e.scrollIntoView({ block: 'nearest' }); } else aviso(t); };
const CH = [...ESC.map(e => e[0]), 'dolor', 'alarma'];
let ocupado = false;
document.addEventListener('submit', async e => {
  e.preventDefault(); if (ocupado) return; ocupado = true;
  const f = e.target, d = Object.fromEntries(new FormData(f));
  document.activeElement?.blur();
  try {
    if (f.id === 'fChequeo') {
      const falta = ESC.find(x => !d[x[0]]); if (falta) return aviso(`Falta responder: ${falta[1].toLowerCase()}.`);
      const c = Object.fromEntries(ESC.map(x => [x[0], +d[x[0]]])); c.dolor = d.dolor || 'no'; c.alarma = !!d.alarma;
      if (await intenta(() => guardar('chequeos', HOY(), c))) { olvida(CH); pinta(true); app.querySelector('.res')?.scrollIntoView({ block: 'center' }); }
    }
    if (f.id === 'fPerfil') {
      const km = lee(d.km), larga = lee(d.larga), dias = [...f.querySelectorAll('[name=dias]:checked')].map(x => +x.value), dl = d.diaLargo === undefined ? -1 : +d.diaLargo;
      if (!d.fecha || dia(d.fecha) < hoy() + 84) return err('Elige una fecha a 12 semanas o más.');
      if (km === null || larga === null || km < 0 || larga < 0 || km > 200 || larga > 60) return err('Revisa los kilómetros por semana y la carrera más larga.');
      if (larga > km * 4.3 && km > 0 || larga > 0 && km === 0) return err('La carrera más larga no encaja con los kilómetros por semana.');
      if (dias.length < 3 || dias.length > 5) return err('Elige entre 3 y 5 días para correr.');
      if (!dias.includes(dl)) return err('El día de la tirada larga tiene que ser uno de tus días para correr.');
      if (!datos.perfil && !d.consiente) return err('Para usar la app hace falta que aceptes guardar tus datos.');
      if (!d.salud) return err('Confirma la casilla de salud antes de crear el plan.');
      const p = { carrera: d.carrera.trim(), fecha: d.fecha, provisional: !!d.provisional, km, larga, seguido: !!d.seguido, dias, diaLargo: dl, salud: true, consiente: datos.perfil?.consiente || HOY(), inicio: HOY() };
      if (await intenta(() => guardar('perfil', '', p), 'Plan calculado desde hoy.')) { borr = {}; if (location.hash !== '#hoy') location.hash = 'hoy'; pinta(true); }
    }
    if (f.id === 'fTest') {
      const km = lee(d.tKm), s = seg(d.tTiempo), fe = d.tFecha || HOY();
      if (!km || km < 1 || km > 43) return aviso('Escribe una distancia entre 1 y 43 km.');
      if (!s || s / km < 150 || s / km > 1200) return aviso('Escribe el tiempo como minutos:segundos, por ejemplo 28:30.');
      if (dia(fe) > hoy()) return aviso('La fecha no puede ser futura.');
      if (await intenta(() => guardar('tests', fe + '-' + Date.now().toString(36), { fecha: fe, km, seg: s, fc: lee(d.tFc), reposo: lee(d.tReposo), conf: +d.tConf || null }), 'Evaluación guardada. Registra también la carrera en Hoy o en Plan para sumar los kilómetros.')) { olvida(['tFecha', 'tKm', 'tTiempo', 'tFc', 'tReposo', 'tConf']); pinta(true); }
    }
    if (f.id === 'fLog') {
      const km = lee(d.lKm), s = seg(d.lTiempo), fe = d.lFecha || HOY(), id = f.dataset.i;
      if (!km || km <= 0 || km > 100) return err('Escribe la distancia en km.');
      if (!s || s / km < 150 || s / km > 1500) return err('Escribe el tiempo como minutos:segundos, por ejemplo 42:10.');
      if (!d.lRpe) return err('Elige una carita.');
      if (dia(fe) > hoy()) return err('La fecha no puede ser futura.');
      const ses = todas().find(x => x.id === id), ef = ses && efectiva(ses).s, ant = datos.sesiones[id], reg = { fecha: fe, km, min: +(s / 60).toFixed(2), rpe: +d.lRpe, nota: d.lNota.trim(), hecho: true, tipo: ant?.tipo || ef?.tipo || 'libre' };
      if (reg.tipo === 'descanso') reg.tipo = 'libre';
      if (rutas.l) reg.ruta = rutas.l;
      if (f.dataset.g || ant?.g) reg.g = f.dataset.g || ant.g;
      if (ses) reg.kmPlan = ant?.kmPlan ?? ef.km;
      const otros = { sesiones: { ...datos.sesiones } }; delete otros.sesiones[id];
      const mx = Plan.largaReciente(otros, dia(fe), datos.perfil), pasa = ses?.tipo !== 'carrera' && mx > 0 && km > mx * Plan.TOPE + .05;
      const sid = id === 'nueva' ? 'x' + fe + '-' + Date.now().toString(36) : id, conMuro = !!f.elements.lMuro, antes = ant?.muro?.c === miEq?.codigo ? ant?.muro : null;
      if (!conMuro) { if (ant?.muro) reg.muro = ant.muro; } else if (d.lMuro) reg.muro = { c: miEq.codigo, txt: d.lTxt.trim(), ts: antes?.ts || Date.now(), ...(d.lRuta && rutas.l ? { ruta: rutas.l } : {}) };
      const aid = `${yo}_${sid}`;
      if (conMuro && antes && !reg.muro && !await intenta(() => quitaActo(aid))) return;   // antes de guardar: si falla, se puede repetir
      if (await intenta(() => guardar('sesiones', sid, reg), pasa ? `Guardado. Has superado en un ${Math.round((km / mx - 1) * 100)} % tu carrera más larga reciente. Tómate los próximos días con calma.` : 'Guardado.')) {
        dlg.close(); pinta(true); if (f.dataset.g) nube.cambia(mio('garmin/' + f.dataset.g), { visto: true }).catch(() => {});
        if (reg.muro && conMuro && !await intenta(() => nube.pon(enMuro('actos/' + aid), { autor: yo, tipo: reg.tipo, fecha: fe, km, min: reg.min, txt: reg.muro.txt, ts: reg.muro.ts, ...(reg.muro.ruta ? { ruta: reg.muro.ruta } : {}) }))) aviso('Tu carrera está guardada, pero no se ha publicado en el muro. Edita el registro y guárdalo otra vez.');
      }
    }
    if (f.id === 'fUnir' || f.id === 'fCrear') {
      const crea = f.id === 'fCrear', alias = (crea ? d.alias2 : d.alias).trim(), cod = crea ? codigo() : d.eCod.trim().toUpperCase(), nom = crea ? d.eNom.trim() : '';
      if (!alias || crea && !nom) return aviso('Rellena los dos campos.');
      if (!COD.test(cod)) return aviso('El código tiene 10 letras y números.');
      if (!navigator.onLine) return aviso('Para entrar en un equipo necesitas conexión.');
      let hay = true;
      if (await intenta(async () => { hay = await entraEquipo(cod, alias, nom); })) {
        if (!hay) return aviso('No existe ningún equipo con ese código.');
        olvida(['alias', 'alias2', 'eCod', 'eNom']); aviso(crea ? 'Equipo creado. Ahora comparte la invitación.' : 'Ya estás en el equipo.'); pinta(true);
      }
    }
    if (f.id === 'fAcceso') {
      const k = $('#aClave').value;
      try { await (modo === 'crear' ? nube.crear(d.correo.trim(), k) : nube.entrar(d.correo.trim(), k)); } catch (x) { err(errAcceso(x)); }
    }
    if (f.id === 'fTraer') {
      let c; try { c = JSON.parse($('#copia').value); } catch { return aviso('Ese texto no es una copia válida.'); }
      const F = x => /^\d{4}-\d\d-\d\d$/.test(x), p = c?.perfil;
      const okP = p && F(p.fecha) && F(p.inicio) && [p.km, p.larga].every(Number.isFinite) && Array.isArray(p.dias) && p.dias.length >= 3 && p.dias.length <= 5 && p.dias.every(x => Number.isInteger(x) && x >= 0 && x < 7) && p.dias.includes(p.diaLargo);
      const vale = { chequeos: (i, v) => F(i) && ESC.every(x => v[x[0]] >= 1 && v[x[0]] <= 5), sesiones: (i, v) => F(v.fecha) && Number.isFinite(v.km) && Number.isFinite(v.min), tests: (i, v) => F(v.fecha) && v.km > 0 && v.seg > 0, movs: (i, v) => F(i) && F(v.a), subidas: (i, v) => F(i) && F(v.f) && ['si', 'no'].includes(v.r), fuerzas: (i, v) => F(i) && F(v.fecha) && v.rpe >= 1 && v.rpe <= 10 };
      const T = LISTAS.flatMap(l => Object.entries(c?.[l] || {}).map(([i, v]) => [l, i, v]));
      if (!okP || T.some(([l, i, v]) => !/^[\w-]{1,60}$/.test(i) || !v || typeof v !== 'object' || !vale[l](i, v))) return aviso('Ese texto no es una copia válida. No se ha traído nada.');
      aviso('Trayendo tus datos…');
      try {
        for (let i = 0; i < T.length; i += 25) await Promise.all(T.slice(i, i + 25).map(([l, id, v]) => nube.pon(donde(l, id), v)));
        await nube.pon(donde('perfil'), { ...p, consiente: p.consiente || HOY() });
        borr = {}; location.hash = 'hoy'; aviso(T.length === 1 ? 'Traído 1 registro.' : `Traídos ${T.length} registros.`);
      } catch { aviso('Se ha cortado a medias. Vuelve a pegar la copia: no se duplicará nada.'); }
    }
    if (f.id === 'fBorra') {
      if (!navigator.onLine) return err('Necesitas conexión para borrar la cuenta.');
      try { await nube.confirma(usuario.clave ? $('#bClave').value : null); } catch (x) { return err(errAcceso(x)); }
      try {
        if (miEq) await saleEquipo();
        for (const l of [...LISTAS, 'garmin']) for (const i of await nube.ids(mio(l))) await nube.quita(donde(l, i));
        await nube.quita(mio('datos/garmin'));
        await nube.quita(donde('perfil')); yo = null; await nube.borraCuenta(); location.reload();
      } catch { err('No se ha terminado de borrar. Recarga la página y repite.'); }
    }
    if (f.id === 'fActo') {
      const min = lee(d.oMin), km = d.oKm.trim() ? lee(d.oKm) : 0;
      if (!OTRAS.includes(d.oTipo)) return aviso('Elige la actividad.');
      if (!min || min <= 0 || min > 1440) return aviso('Escribe la duración en minutos.');
      if (km === null || km < 0 || km > 400) return aviso('Revisa la distancia.');
      const fe = d.oFecha || HOY(); if (dia(fe) > hoy()) return aviso('La fecha no puede ser futura.');
      if (await intenta(() => nube.pon(enMuro(`actos/${yo}_o${Date.now().toString(36)}`), { autor: yo, tipo: d.oTipo, fecha: fe, km, min, txt: d.oTxt.trim(), ts: Date.now(), ...(d.oRuta && rutas.o ? { ruta: rutas.o } : {}) }), 'Publicado en el muro.')) { olvida(['oTipo', 'oFecha', 'oMin', 'oKm', 'oTxt', 'oRuta']); rutas.o = null; pinta(true); if ($('#otraAct')) $('#otraAct').open = false; }
    }
    if (f.classList.contains('fCom')) {
      const aid = f.dataset.i, k = 'c-' + aid, txt = String(d[k] || '').trim(); if (!txt) return aviso('Escribe un comentario.');
      if (await intenta(() => nube.pon(enMuro(`comentarios/${yo}_${Date.now().toString(36)}`), { autor: yo, acto: aid, txt, ts: Date.now() }))) { olvida([k]); pinta(true); }
    }
    if (f.id === 'fAnimo') {
      const txt = d.aTxt.trim(), m = equipo[yo]; if (!txt || !m) return aviso('Escribe un mensaje.');
      if (await intenta(() => fichaEquipo({ ...m, animos: [{ para: d.aPara, txt, ts: Date.now() }, ...lista(m.animos)].slice(0, 20) }), 'Ánimos enviados.')) { olvida(['aTxt']); pinta(true); if ($('#envAni')) $('#envAni').open = false; }
    }
    if (f.id === 'fLog' || f.id === 'fPerfil') sincroniza();
  } finally { ocupado = false; }
});
// Archivo del reloj: rellena el formulario, y la persona revisa y guarda.
document.addEventListener('change', async e => {
  const t = e.target; if (!t.matches('[data-f]') || !t.files[0]) return;
  const f = t.form, p = f.querySelector('.leido'), di = x => { p.hidden = false; p.textContent = x; }, pon = (n, v) => { const c = f.elements[n]; c.value = borr[n] = v; };
  let a; try { a = await leeActividad(t.files[0]); } catch (x) { t.value = ''; return di(x.message); }
  if (!f.isConnected) return aviso('La pantalla ha cambiado. Vuelve a elegir el archivo.');
  const ponRuta = k => { rutas[k] = a.ruta; borr[k + 'Ruta'] = false; const v = f.querySelector('.verRuta'); if (v) v.innerHTML = verRuta(k); };
  const c = a.cuando, fe = `${c.getFullYear()}-${String(c.getMonth() + 1).padStart(2, '0')}-${String(c.getDate()).padStart(2, '0')}`, km = a.km > 0 ? String(+a.km.toFixed(2)).replace('.', ',') : '';
  const leido = `Leído: ${fx(fe, 1)}, ${km ? km + ' km en ' : ''}${hms(a.seg)}.${a.pausas ? ' En GPX el tiempo incluye las pausas.' : ''}`;
  if (f.id === 'fActo') {
    if (a.tipo === 'correr') return di('Es una carrera. Usa «Registrar una carrera» para que cuente en tu plan.');
    pon('oFecha', fe); pon('oMin', num(a.seg / 60)); pon('oKm', km); $('#oTipo-' + a.tipo).checked = true; borr.oTipo = a.tipo; ponRuta('o');
    return di(leido + ' Revisa y publica.');
  }
  if (a.tipo !== 'correr' && a.tipo !== 'otra') return di('Ese archivo es de otro deporte. No se añade como carrera: publícalo en Equipo, «Publicar otro deporte».');
  pon('lFecha', fe); pon('lKm', km); pon('lTiempo', hms(a.seg)); ponRuta('l');
  const igual = yaEsta(fe, a.km, f.dataset.i);
  // Si ese día había una sesión sin registrar, esta carrera es esa sesión.
  if (f.dataset.nueva) { const s = todas().find(x => x.fecha === fe && !datos.sesiones[x.id]); f.dataset.i = s && !igual ? s.id : 'nueva'; if (s && !igual) return di(`${leido} Contará como tu sesión de ese día: ${s.nombre.toLowerCase()}. Elige una carita y guarda.`); }
  di(leido + (igual ? ' Ojo: ya tienes una carrera igual ese día.' : ' Elige una carita y guarda.'));
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const { a, i } = b.dataset;
  if (a === 'recarga') location.reload();
  if (a === 'cierra') { dlg.querySelector('iframe')?.remove(); dlg.close(); }
  if (a === 'ses') dSesion(i);
  if (a === 'alMuro') { dlg.close(); const va = () => document.getElementById('act-' + i)?.scrollIntoView(); if (location.hash === '#equipo') va(); else { addEventListener('hashchange', () => setTimeout(va), { once: true }); location.hash = 'equipo'; } }
  if (a === 'log') dLog(i);
  if (a === 'extra') dLog('nueva');
  if (a === 'deGarmin' && garmin[i]) { const s = todas().find(x => x.fecha === garmin[i].fecha && !datos.sesiones[x.id]); dLog(s ? s.id : 'nueva', i); }
  if (a === 'noGarmin') { if (b.dataset.ok) intenta(() => nube.cambia(mio('garmin/' + i), { visto: true }), 'No se añadirá.'); else { b.dataset.ok = 1; b.textContent = 'Pulsa otra vez para descartarla'; } }
  if (a === 'fecha') { $('#fecha').value = borr.fecha = i; $('#provisional').checked = borr.provisional = true; }
  if (a === 'original') { const c = datos.chequeos[HOY()]; intenta(() => guardar('chequeos', HOY(), { ...c, original: !c.original })); }
  if (a === 'rechequeo') { const c = datos.chequeos[HOY()]; await intenta(() => borrar('chequeos', HOY())); borr = { ...borr, ...c }; pinta(true); }
  if (a === 'video') dVideo(i, dlg.contains(b) && b.dataset.s);
  if (a === 'per' || a === 'paso') { if (a === 'per') { per = i; atr = 0; } else atr = Math.max(0, atr + +i); pinta(true); const q = app.querySelector(`[data-a="${a}"][data-i="${i}"]`); (q?.disabled ? app.querySelector('[data-a="paso"]:not(:disabled)') : q)?.focus(); }
  if (a === 'brave') { conBrave = !conBrave; try { localStorage.brave = conBrave ? '1' : ''; } catch { } pinta(true); aviso(conBrave ? 'Verás «Abrir en Brave» junto a cada vídeo.' : 'Botón de Brave quitado.'); }
  if (a === 'baja') $('#fuerza')?.scrollIntoView({ behavior: 'smooth' });
  if (a === 'fz') { if (await intenta(() => guardar('fuerzas', i, { fecha: i, rpe: +b.dataset.r, v: b.dataset.v }), 'Fuerza anotada.') && dlg.open) dlg.close(); }
  if (a === 'fzQuita') { if (await intenta(() => borrar('fuerzas', i), 'Registro de fuerza borrado.') && dlg.open) dlg.close(); }
  if (a === 'subeSi' || a === 'subeNo') intenta(() => guardar('subidas', i, { r: a === 'subeSi' ? 'si' : 'no', f: HOY() }), a === 'subeSi' ? 'Nivel subido desde la semana que viene.' : 'El plan sigue como estaba.');
  if (a === 'nohecha') { const s = todas().find(x => x.id === i), ef = efectiva(s).s; if (await intenta(() => guardar('sesiones', i, { fecha: s.fecha, km: 0, min: 0, rpe: 0, hecho: false, tipo: s.tipo, kmPlan: ef.km }), 'Anotado. No hace falta recuperarla.')) dlg.close(); }
  if (a === 'bravo') { const id = `${i}_${yo}`; if (muro.bravos[id]) intenta(() => nube.quita(enMuro('bravos/' + id))); else intenta(() => nube.pon(enMuro('bravos/' + id), { autor: yo, acto: i, ts: Date.now() })); }
  if (a === 'quitaCom') { if (b.dataset.ok) intenta(() => nube.quita(enMuro('comentarios/' + i)), 'Comentario borrado.'); else { b.dataset.ok = 1; b.textContent = '¿Seguro? Borrar'; } }
  if (a === 'quitaActo') {
    if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Pulsa otra vez para quitar'; }
    else { const r = i.startsWith(yo + '_') && datos.sesiones[i.slice(yo.length + 1)]; intenta(async () => { await quitaActo(i); if (r) await guardar('sesiones', i.slice(yo.length + 1), { ...r, ...(rutaDe(r) ? { ruta: rutaDe(r) } : {}), muro: undefined }); }, r ? 'Quitada del muro. La carrera sigue en tu registro.' : 'Quitada del muro.'); }
  }
  if (a === 'borraLog') { if (b.dataset.ok) { const r = datos.sesiones[i]; if (await intenta(async () => { if (eqEstado === 'ok' && !muroMal && r?.muro?.c === miEq.codigo) await quitaActo(`${yo}_${i}`); await borrar('sesiones', i); }, 'Registro borrado.')) dlg.close(); } else { b.dataset.ok = 1; b.textContent = 'Pulsa otra vez para borrar'; } }
  if (a === 'borraTest') { if (b.dataset.ok) intenta(() => borrar('tests', i), 'Evaluación borrada.'); else { b.dataset.ok = 1; b.textContent = '¿Seguro? Borrar'; } }
  if (a === 'mueve') {
    const s = todas().find(x => x.id === i), n = dia(b.dataset.d), dura = x => ['larga', 'calidad', 'test', 'hito'].includes(x.tipo), choca = dura(s) && todas().some(x => x.id !== i && dura(x) && Math.abs(x.d - n) === 1);
    if (await intenta(() => b.dataset.d === i ? borrar('movs', i) : guardar('movs', i, { a: b.dataset.d }), choca ? 'Movida. Ojo: queda pegada a otra sesión dura.' : 'Sesión movida.')) dlg.close();
  }
  if (a === 'frase') { $('#aTxt').value = borr.aTxt = FRASES[i]; }
  if (a === 'modo') { modo = modo === 'crear' ? 'entrar' : 'crear'; vAcceso(); }
  if (a === 'google') { try { await nube.google(); } catch (x) { err(errAcceso(x)); } }
  if (a === 'recupera') { const c = $('#aCorreo').value.trim(); if (!c) return err('Escribe tu correo y vuelve a pulsar.'); try { await nube.recupera(c); err('Si hay una cuenta con ese correo, recibirás un enlace. Mira también en spam.'); } catch (x) { err(errAcceso(x)); } }
  if (a === 'sal') { if (!navigator.onLine) return aviso('Conéctate antes de cerrar sesión, para no perder cambios.'); yo = null; try { await nube.salir(); } catch { } location.reload(); }
  if (a === 'dBorra') abre(`<form id="fBorra" class="pila"><h2>Borrar mi cuenta</h2><p>Se borran tu plan, chequeos, sesiones, evaluaciones, tu ficha de equipo y tus publicaciones del muro. No se puede deshacer.</p>${usuario.clave ? '<label for="bClave">Contraseña<input id="bClave" type="password" autocomplete="current-password" required></label>' : '<p>Te pediremos confirmar con Google.</p>'}<p id="fErr" role="alert" style="color:var(--hot);font-weight:600"></p><div class="fila"><button class="mal">Borrar todo</button><button type="button" data-a="cierra">Cancelar</button></div></form>`);
  if (a === 'invita') {
    const t = { title: 'Maratón 2028', text: `Únete a mi equipo «${miEq.nombre}» para entrenar juntos.`, url: enlace() };
    try { if (navigator.share) await navigator.share(t); else { await navigator.clipboard.writeText(`${t.text} ${t.url}`); aviso('Invitación copiada. Pégala donde quieras.'); } } catch (x) { if (x?.name !== 'AbortError') aviso(`Copia este enlace: ${t.url}`); }
  }
  if (a === 'expulsa') { if (b.dataset.ok) intenta(async () => { await limpiaMuro(i); await nube.quita(`equipos/${miEq.codigo}/miembros/${i}`); }, 'Ya no está en el equipo.'); else { b.dataset.ok = 1; b.textContent = 'Pulsa otra vez para quitar'; } }
  if (a === 'olvidaEq') intenta(saleEquipo);
  if (a === 'salir') { if (b.dataset.ok) intenta(saleEquipo, 'Has salido. Se han borrado tu ficha, tus mensajes y tus publicaciones; tu plan sigue igual.'); else { b.dataset.ok = 1; b.textContent = 'Pulsa otra vez para salir'; } }
  if (['nohecha', 'borraLog', 'mueve'].includes(a)) sincroniza();
  if (a === 'copia') { try { await navigator.clipboard.writeText(JSON.stringify(datos, null, 1)); aviso('Datos copiados.'); } catch { aviso('El navegador no ha permitido copiar.'); } }
});

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
arranca();
}
