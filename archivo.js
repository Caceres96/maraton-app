// Lee una actividad exportada del reloj (.fit, .tcx, .gpx o .zip). Todo ocurre en el dispositivo: no se envía nada.
// Devuelve { cuando: Date, km, seg, tipo, ruta } o lanza un Error con un mensaje para la persona.
const MAX = 40e6;
const falla = t => { throw Object.assign(new Error(t), { claro: true }); };
const DEPORTE = { running: 'correr', biking: 'bici', cycling: 'bici', swimming: 'nado', hiking: 'monte', walking: 'paseo', training: 'fuerza' };
const tipoDe = t => { t = String(t || '').toLowerCase(); return DEPORTE[t] || (/run/.test(t) ? 'correr' : /cycl|bik/.test(t) ? 'bici' : /swim/.test(t) ? 'nado' : /hik/.test(t) ? 'monte' : /walk/.test(t) ? 'paseo' : /strength/.test(t) ? 'fuerza' : 'otra'); };

// Forma de la ruta, sin coordenadas: quita 200 m al salir y al llegar, y deja un dibujo de 0 a 1000 sin lugar ni escala.
const RECORTE = 200, PUNTOS = 120;
function dibujo(P) {
  P = P.filter(([a, o]) => isFinite(a) && isFinite(o) && (a || o) && Math.abs(a) <= 90 && Math.abs(o) <= 180); if (P.length < 10) return null;
  const c = Math.cos(P[0][0] * Math.PI / 180), Q = P.map(([a, o]) => [o * c * 111320, -a * 111320]), D = [0];
  for (let i = 1; i < Q.length; i++) D.push(D[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
  const fin = D.at(-1); if (fin < RECORTE * 2 + 400) return null;
  const R = Q.filter((_, i) => D[i] >= RECORTE && D[i] <= fin - RECORTE); if (R.length < 5) return null;
  const X = R.map(q => q[0]), Y = R.map(q => q[1]), lim = (A, f) => A.reduce((m, v) => f(m, v)), x0 = lim(X, Math.min), y0 = lim(Y, Math.min), t = Math.max(lim(X, Math.max) - x0, lim(Y, Math.max) - y0);
  if (t < 30) return null;                                  // cinta o GPS parado
  const N = R.map(([x, y]) => [(x - x0) / t * 1000, (y - y0) / t * 1000]);
  let S = N;
  for (let e = 3; S === N || S.length > PUNTOS; e *= 1.5) {   // simplifica (Douglas-Peucker) hasta que quepa
    const si = new Uint8Array(N.length), pila = [[0, N.length - 1]]; si[0] = si[N.length - 1] = 1;
    while (pila.length) {
      const [i, j] = pila.pop(), [ax, ay] = N[i], dx = N[j][0] - ax, dy = N[j][1] - ay, l = dx * dx + dy * dy; let m = 0, k = 0;
      for (let q = i + 1; q < j; q++) { const u = l ? Math.max(0, Math.min(1, ((N[q][0] - ax) * dx + (N[q][1] - ay) * dy) / l)) : 0, h = Math.hypot(N[q][0] - ax - u * dx, N[q][1] - ay - u * dy); if (h > m) { m = h; k = q; } }
      if (m > e) { si[k] = 1; pila.push([i, k], [k, j]); }
    }
    S = N.filter((_, i) => si[i]);
  }
  if (S.length < 3) return null;
  return S.map(p => p.map(Math.round).join(',')).join(' ');
}

async function deZip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) falla('El archivo .zip está dañado.');
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0 && v.getUint32(p, true) === 0x02014b50; n--) {
    const metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true), largo = v.getUint16(p + 28, true), nombre = new TextDecoder().decode(b.subarray(p + 46, p + 46 + largo)), l = v.getUint32(p + 42, true);
    if (/\.(fit|tcx|gpx)$/i.test(nombre) && !/(^|\/)(\._|__MACOSX)/.test(nombre)) {
      const ini = l + 30 + v.getUint16(l + 26, true) + v.getUint16(l + 28, true), d = b.subarray(ini, ini + tam);
      if (metodo === 0) return d;
      if (metodo !== 8) break;
      const lector = new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), T = []; let total = 0;
      for (let r; !(r = await lector.read()).done;) { total += r.value.length; if (total > MAX) { lector.cancel(); falla('El archivo es demasiado grande.'); } T.push(r.value); }
      return new Uint8Array(await new Blob(T).arrayBuffer());
    }
    p += 46 + largo + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  falla('En el .zip no hay ninguna actividad .fit, .tcx o .gpx.');
}

// FIT: mensajes 18 (resumen de la sesión) y 20 (puntos con posición).
const FIT_DEP = { 1: 'correr', 2: 'bici', 5: 'nado', 10: 'fuerza', 11: 'paseo', 17: 'monte' };
function deFit(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), fin = Math.min(b.length, b[0] + v.getUint32(4, true)), defs = {}, S = [], G = []; let p = b[0];
  while (p < fin) {
    const c = b[p++];
    if (c & 0x80 || !(c & 0x40)) {                       // datos (cabecera comprimida o normal)
      const d = defs[c & 0x80 ? c >> 5 & 3 : c & 15]; if (!d) falla('El archivo .fit está dañado.');
      if (p + d.total > b.length) break;
      if (d.msg === 18) {
        const s = {}; let q = p;
        for (const f of d.campos) { if (f.t === 4) { const x = v.getUint32(q, d.le); if (x !== 0xffffffff) s[f.n] = x; } else if (f.t === 1 && b[q] !== 255) s[f.n] = b[q]; q += f.t; }
        S.push(s);
      }
      if (d.msg === 20 && d.lat !== undefined && d.lon !== undefined) { const a = v.getInt32(p + d.lat, d.le), o = v.getInt32(p + d.lon, d.le); if (a !== 0x7fffffff && o !== 0x7fffffff) G.push([a * 180 / 2 ** 31, o * 180 / 2 ** 31]); }
      p += d.total;
    } else {                                             // definición
      const le = b[p + 1] === 0, n = b[p + 4], d = { le, msg: v.getUint16(p + 2, le), campos: [], total: 0 }; p += 5;
      for (let i = 0; i < n; i++, p += 3) { if (b[p + 1] === 4 && b[p] < 2) d[b[p] ? 'lon' : 'lat'] = d.total; d.campos.push({ n: b[p], t: b[p + 1] }); d.total += b[p + 1]; }
      if (c & 0x20) { const m = b[p++]; for (let i = 0; i < m; i++, p += 3) d.total += b[p + 1]; }
      defs[c & 15] = d;
    }
  }
  const s = S.find(s => s[5] === 1) || S[0]; if (!s || s[2] === undefined) falla('Ese .fit no contiene una actividad.');
  return { cuando: new Date((s[2] + 631065600) * 1000), km: (s[9] || 0) / 1e5, seg: (s[8] ?? s[7] ?? 0) / 1000, tipo: FIT_DEP[s[5]] || 'otra', ruta: dibujo(G) };
}

const hijos = (e, n) => [...e.children].filter(x => x.localName === n), todos = (e, n) => [...e.getElementsByTagNameNS('*', n)];
function deXml(txt) {
  const x = new DOMParser().parseFromString(txt, 'application/xml'), raiz = x.documentElement.localName;
  if (x.querySelector('parsererror')) falla('El archivo está dañado o incompleto.');
  if (raiz === 'TrainingCenterDatabase') {
    const A = todos(x, 'Activity'), a = A.find(a => a.getAttribute('Sport') === 'Running') || A[0]; if (!a) falla('El archivo no contiene ninguna actividad.');
    const L = hijos(a, 'Lap'), suma = n => L.reduce((t, l) => t + (parseFloat(hijos(l, n)[0]?.textContent) || 0), 0);
    return { cuando: new Date(hijos(a, 'Id')[0]?.textContent || L[0]?.getAttribute('StartTime')), km: suma('DistanceMeters') / 1000, seg: suma('TotalTimeSeconds'), tipo: tipoDe(a.getAttribute('Sport')), ruta: dibujo(todos(a, 'Position').map(q => ['LatitudeDegrees', 'LongitudeDegrees'].map(n => parseFloat(hijos(q, n)[0]?.textContent)))) };
  }
  if (raiz === 'gpx') {
    const t = todos(x, 'trk')[0]; if (!t) falla('Ese .gpx es una ruta, no una actividad.');
    const R = Math.PI / 180; let m = 0;
    for (const s of todos(t, 'trkseg')) { let u; for (const q of todos(s, 'trkpt')) { const a = q.getAttribute('lat') * R, o = q.getAttribute('lon') * R; if (u) m += 12742000 * Math.asin(Math.min(1, Math.sqrt(Math.sin((a - u[0]) / 2) ** 2 + Math.cos(a) * Math.cos(u[0]) * Math.sin((o - u[1]) / 2) ** 2))); u = [a, o]; } }
    const T = todos(t, 'time').map(e => Date.parse(e.textContent)).filter(isFinite); if (T.length < 2) falla('Ese .gpx no tiene horas: es una ruta, no una actividad.');
    return { cuando: new Date(T[0]), km: m / 1000, seg: (T.at(-1) - T[0]) / 1000, tipo: tipoDe(hijos(t, 'type')[0]?.textContent), pausas: true, ruta: dibujo(todos(t, 'trkpt').map(q => [+q.getAttribute('lat'), +q.getAttribute('lon')])) };
  }
  falla('Ese archivo no es una actividad de Garmin.');
}

export async function leeActividad(f) {
  try {
    if (f.size > MAX) falla('El archivo es demasiado grande.');
    let b = new Uint8Array(await f.arrayBuffer());
    if (b[0] === 0x50 && b[1] === 0x4b) b = await deZip(b);
    const r = b.length > 14 && String.fromCharCode(...b.subarray(8, 12)) === '.FIT' ? deFit(b) : deXml(new TextDecoder().decode(b).trim());
    if (isNaN(r.cuando) || !(r.seg > 0)) falla('El archivo no tiene fecha o duración.');
    return r;
  } catch (e) { throw e.claro ? e : new Error('No se ha podido leer el archivo. Prueba a exportarlo como TCX.'); }
}
