// Lee una actividad exportada del reloj (.fit, .tcx, .gpx o .zip). Todo ocurre en el dispositivo: no se envía nada.
// Devuelve { cuando: Date, km, seg, tipo } o lanza un Error con un mensaje para la persona.
const MAX = 40e6;
const falla = t => { throw Object.assign(new Error(t), { claro: true }); };
const DEPORTE = { running: 'correr', biking: 'bici', cycling: 'bici', swimming: 'nado', hiking: 'monte', walking: 'paseo', training: 'fuerza' };
const tipoDe = t => { t = String(t || '').toLowerCase(); return DEPORTE[t] || (/run/.test(t) ? 'correr' : /cycl|bik/.test(t) ? 'bici' : /swim/.test(t) ? 'nado' : /hik/.test(t) ? 'monte' : /walk/.test(t) ? 'paseo' : /strength/.test(t) ? 'fuerza' : 'otra'); };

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

// FIT: solo interesa el mensaje 18 (resumen de la sesión).
const FIT_DEP = { 1: 'correr', 2: 'bici', 5: 'nado', 10: 'fuerza', 11: 'paseo', 17: 'monte' };
function deFit(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), fin = Math.min(b.length, b[0] + v.getUint32(4, true)), defs = {}, S = []; let p = b[0];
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
      p += d.total;
    } else {                                             // definición
      const le = b[p + 1] === 0, n = b[p + 4], d = { le, msg: v.getUint16(p + 2, le), campos: [], total: 0 }; p += 5;
      for (let i = 0; i < n; i++, p += 3) { d.campos.push({ n: b[p], t: b[p + 1] }); d.total += b[p + 1]; }
      if (c & 0x20) { const m = b[p++]; for (let i = 0; i < m; i++, p += 3) d.total += b[p + 1]; }
      defs[c & 15] = d;
    }
  }
  const s = S.find(s => s[5] === 1) || S[0]; if (!s || s[2] === undefined) falla('Ese .fit no contiene una actividad.');
  return { cuando: new Date((s[2] + 631065600) * 1000), km: (s[9] || 0) / 1e5, seg: (s[8] ?? s[7] ?? 0) / 1000, tipo: FIT_DEP[s[5]] || 'otra' };
}

const hijos = (e, n) => [...e.children].filter(x => x.localName === n), todos = (e, n) => [...e.getElementsByTagNameNS('*', n)];
function deXml(txt) {
  const x = new DOMParser().parseFromString(txt, 'application/xml'), raiz = x.documentElement.localName;
  if (x.querySelector('parsererror')) falla('El archivo está dañado o incompleto.');
  if (raiz === 'TrainingCenterDatabase') {
    const A = todos(x, 'Activity'), a = A.find(a => a.getAttribute('Sport') === 'Running') || A[0]; if (!a) falla('El archivo no contiene ninguna actividad.');
    const L = hijos(a, 'Lap'), suma = n => L.reduce((t, l) => t + (parseFloat(hijos(l, n)[0]?.textContent) || 0), 0);
    return { cuando: new Date(hijos(a, 'Id')[0]?.textContent || L[0]?.getAttribute('StartTime')), km: suma('DistanceMeters') / 1000, seg: suma('TotalTimeSeconds'), tipo: tipoDe(a.getAttribute('Sport')) };
  }
  if (raiz === 'gpx') {
    const t = todos(x, 'trk')[0]; if (!t) falla('Ese .gpx es una ruta, no una actividad.');
    const R = Math.PI / 180; let m = 0;
    for (const s of todos(t, 'trkseg')) { let u; for (const q of todos(s, 'trkpt')) { const a = q.getAttribute('lat') * R, o = q.getAttribute('lon') * R; if (u) m += 12742000 * Math.asin(Math.min(1, Math.sqrt(Math.sin((a - u[0]) / 2) ** 2 + Math.cos(a) * Math.cos(u[0]) * Math.sin((o - u[1]) / 2) ** 2))); u = [a, o]; } }
    const T = todos(t, 'time').map(e => Date.parse(e.textContent)).filter(isFinite); if (T.length < 2) falla('Ese .gpx no tiene horas: es una ruta, no una actividad.');
    return { cuando: new Date(T[0]), km: m / 1000, seg: (T.at(-1) - T[0]) / 1000, tipo: tipoDe(hijos(t, 'type')[0]?.textContent), pausas: true };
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
