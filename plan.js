// Motor del plan: funciones puras, sin DOM ni almacenamiento.
// Las fechas son textos 'YYYY-MM-DD' y se operan como números de día (sin husos ni cambios de hora).
const Plan = (() => {
  const dia = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
  const iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const ds = n => (((n + 3) % 7) + 7) % 7;            // 0 = lunes
  const lunes = n => n - ds(n);
  const hoy = () => { const t = new Date(); return Math.round(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5); };
  const media = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const abajo = (x, p) => Math.floor(x / p + 1e-6) * p;
  const redondo = x => +(x < 10 ? abajo(x, .1) : abajo(x, .5)).toFixed(1);

  const TOPE = 1.10;        // sobre la carrera más larga de los últimos 30 días
  const SUBE = 1.08, MAX_SUBE = 3; // cada subida aceptada adelanta la curva un 8 %; tres como mucho por plan
  const MIN_LARGA = 2;      // km de partida para quien empieza de cero
  const PICO = { 3: 50, 4: 58, 5: 68 };
  const CUOTA = { 3: .5, 4: .42, 5: .38 }, CUOTA_M = { 3: .62, 4: .55, 5: .48 }, CUOTA_H = { 3: .55, 4: .48, 5: .42 };

  // k = semanas que faltan (0 = semana de la carrera)
  function extra(K) { return Math.max(0, Math.floor((K - 70) / 4) * 4); }
  function fase(k, E) {
    if (k <= 2) return 'Afinamiento';
    if (k <= 17) return 'Maratón';
    if (k < 18 + E) return 'Consolidación';
    if (k < 34 + E) return 'Media maratón';
    if (k < 46 + E) return '10 km';
    return 'Base';
  }
  function interpola(k, pts) {           // pts ordenados de k mayor a k menor
    if (k >= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [a, va] = pts[i - 1], [b, vb] = pts[i];
      if (k >= b) return va + (vb - va) * (a - k) / (a - b);
    }
    return pts.at(-1)[1];
  }
  const anclas = (K, v0, resto) => [[K, v0], ...resto.filter(p => p[0] < K).map(p => [p[0], Math.max(p[1], Math.min(v0, resto.at(-1)[1]))])];

  function calidad(f, i, km) {
    const c = Math.max(3, Math.min(6, Math.round(km - 3)));
    if (f === '10 km') return ['Series', `15 min suaves. ${c} × 3 min fuertes con 2 min de trote suave entre medias. 10 min suaves.`, '7–8'];
    if (f === 'Media maratón' || f === 'Consolidación') return i % 2
      ? ['Ritmo sostenido', `15 min suaves. ${km >= 9 ? 3 : 2} × 8 min a un ritmo exigente pero controlado, con 2 min suaves. 10 min suaves.`, '6–7']
      : ['Cuestas', '15 min suaves. 6–8 subidas de 45 s con buena técnica; baja caminando. 10 min suaves.', '7–8'];
    if (f === 'Maratón') return ['Ritmo maratón', `2 km suaves. ${Math.max(3, Math.round(km * .5))} km al ritmo que quieres llevar en la carrera. El resto, suave.`, '5–6'];
    return ['Suave con progresivos', 'Rodaje suave. Al final, 5 aceleraciones de 20 s sin esprintar, con 1 min caminando.', '4–5'];
  }
  const CAMINA = [[2, 1], [2, 1], [3, 1], [3, 1], [5, 1], [5, 1], [8, 1], [8, 1], [12, 1], [12, 1]];

  // Señales de una semana ya terminada → qué hacer con la siguiente
  function valora(sem, datos) {
    if (!sem.sesiones.length) return { d: 'avanza', por: 'Era una semana parcial.' };
    const ini = dia(sem.ini), fin = ini + 6, dentro = f => dia(f) >= ini && dia(f) <= fin;
    let plan = 0, hecho = 0; const suaves = [];
    for (const s of sem.sesiones) { const r = datos.sesiones[s.id], c = datos.chequeos[s.fecha], a = c && ajusta(s, c); plan += r?.kmPlan ?? (a && (a.forzado || !c.original) ? a.sesion.km : s.km); }
    for (const r of Object.values(datos.sesiones)) if (r.hecho && dentro(r.fecha)) {
      hecho += r.km; if (['rodaje', 'control', 'larga'].includes(r.tipo) && r.rpe) suaves.push(r.rpe);
    }
    const ch = Object.entries(datos.chequeos).filter(([f]) => dentro(f)).map(e => e[1]);
    const F = media(ch.map(fisico)), M = media(ch.map(mental)), malos = ch.filter(c => fisico(c) < 3 || mental(c) < 2.5).length;
    const dolor = ch.filter(c => c.dolor === 'cambia' || c.alarma).length;
    const c = plan ? hecho / plan : 1, // sin km previstos (descansos indicados) no hay incumplimiento
      e = media(suaves), pc = Math.round(c * 100);
    const r = { cumplido: c, fisico: F, mental: M, esfuerzo: e };
    if (dolor) return { ...r, d: 'baja', por: 'La semana pasada hubo dolor que cambiaba tu zancada o una señal de alarma.' };
    if (c < .5) return { ...r, d: 'baja', por: `La semana pasada hiciste el ${pc} % de lo previsto. Se retoma más abajo, sin recuperar lo perdido.` };
    if (ch.length >= 2 && F < 2.5) return { ...r, d: 'baja', por: 'Tu estado físico medio fue bajo la semana pasada.' };
    if (c < .8) return { ...r, d: 'mantiene', por: `La semana pasada hiciste el ${pc} % de lo previsto.` };
    if (malos >= 2) return { ...r, d: 'mantiene', por: `Tuviste ${malos} días bajos la semana pasada, físicos o mentales.` };
    if (e !== null && e >= 5) return { ...r, d: 'mantiene', por: 'Las carreras suaves te costaron más de la cuenta. Deberían ser fáciles 🙂: si no puedes hablar, afloja.' };
    return { ...r, d: 'avanza', por: 'La semana pasada salió como estaba previsto.' };
  }

  const fisico = c => (c.energia + c.sueno + c.piernas) / 3;
  const mental = c => (c.animo + c.calma + c.ganas) / 3;

  // Carrera más larga registrada en los 30 días anteriores a n (n excluido)
  function largaReciente(datos, n, perfil) {
    const v = Object.values(datos.sesiones).filter(r => r.hecho && dia(r.fecha) < n && n - dia(r.fecha) <= 30).map(r => r.km);
    if (perfil && n >= dia(perfil.inicio) && n - dia(perfil.inicio) <= 30) v.push(perfil.larga);
    return v.length ? Math.max(...v) : 0;
  }

  // Lunes de las semanas en que se aceptó subir. Cambiar el perfil empieza un plan nuevo y las deja sin efecto.
  const subidas = (perfil, datos) => Object.entries(datos.subidas || {}).filter(([, v]) => v.r === 'si' && v.f > perfil.inicio).map(e => e[0]).sort().slice(0, MAX_SUBE);

  // ¿Toca proponer una subida? Tres semanas seguidas cumplidas, fáciles y con buenos chequeos. Solo propone: decide la persona.
  function propone(perfil, datos, HOY = hoy()) {
    const { semanas } = genera(perfil, datos, HOY), L = lunes(HOY), w = semanas.findIndex(s => dia(s.ini) === L), id = iso(L);
    if (w < 3 || semanas[w].k <= 18 || !perfil.seguido && w < CAMINA.length || subidas(perfil, datos).length >= MAX_SUBE) return null;
    if (Object.entries(datos.subidas || {}).some(([i, v]) => v.f > perfil.inicio && L - dia(i) < 28)) return null;
    const tres = semanas.slice(w - 3, w), de = (o, f) => Object.entries(o).filter(([i, r]) => { const d = dia(f(i, r)); return d >= L - 21 && d <= HOY; }).map(e => e[1]);
    if (tres.some(s => s.sesiones.length < 2)) return null;
    const v = tres.map(s => valora(s, datos));
    if (v.some(x => x.d !== 'avanza' || x.cumplido < .9 || x.esfuerzo === null)) return null;
    const S = de(datos.sesiones, (i, r) => r.fecha).filter(r => r.hecho && ['rodaje', 'control', 'larga'].includes(r.tipo) && r.rpe);
    if (S.some(r => r.rpe >= 7.5) || S.filter(r => r.rpe < 5).length < S.length * .8) return null;
    const C = de(datos.chequeos, i => i);
    if (C.length < 6 || C.some(c => c.dolor !== 'no' || c.alarma || fisico(c) < 3 || mental(c) < 2.5) || media(C.map(fisico)) < 3.5 || media(C.map(mental)) < 3.5) return null;
    const con = genera(perfil, { ...datos, subidas: { ...datos.subidas, [id]: { r: 'si', f: iso(HOY) } } }, HOY).semanas;
    const n = semanas.findIndex((s, i) => i > w && i <= w + 4 && con[i].km - s.km >= 1);
    return n < 0 ? null : { id, ini: semanas[n].ini, antes: semanas[n].km, luego: con[n].km };
  }

  function genera(perfil, datos, HOY = hoy()) {
    const ini0 = dia(perfil.inicio), L0 = lunes(ini0), carrera = dia(perfil.fecha), K = (lunes(carrera) - L0) / 7, E = extra(K);
    const n = perfil.dias.length, s0 = Math.max(perfil.km, n * 2), P = Math.max(PICO[n], s0 * 1.05);
    const vol = anclas(K, s0, [[46 + E, Math.max(.45 * P, Math.min(s0 * 1.25, .58 * P))], [34 + E, .62 * P], [18 + E, .72 * P], ...(E ? [[18, .75 * P]] : []), [3, P]]);
    const l0 = Math.max(perfil.larga, MIN_LARGA);
    const lar = anclas(K, l0, [[46 + E, Math.max(13, Math.min(l0 * 1.2, 16))], [34 + E, 16.5], [19 + E, 20], ...(E ? [[18, 20]] : []), [3, 31]]);
    // Historial de distancias: lo registrado; de hoy en adelante, lo previsto.
    const hist = Object.values(datos.sesiones).filter(r => r.hecho).map(r => [dia(r.fecha), r.km]);
    hist.push([ini0, l0]);
    const tope = d => {
      const v = hist.filter(h => h[0] < d && d - h[0] <= 30 || h[0] === ini0 && d === ini0).map(h => h[1]);
      if (v.length) return Math.max(...v) * TOPE;
      return Math.max(MIN_LARGA, .5 * Math.max(...hist.filter(h => h[0] < d).map(h => h[1]), MIN_LARGA)); // vuelta tras un mes parado
    };
    const dl = perfil.diaLargo, dist = d => Math.min((d - dl + 7) % 7, (dl - d + 7) % 7);
    const cand = perfil.dias.filter(d => d !== dl && dist(d) >= 2).sort((a, b) => dist(b) - dist(a) || a - b)[0];
    const sub = subidas(perfil, datos).map(dia), semanas = []; let ref = s0, previa = null;

    for (let w = 0; w <= K; w++) {
      const k = K - w, L = L0 + w * 7, f = fase(k, E), descarga = w > 0 && k > 2 && k % 4 === 2;
      const juicio = previa ? (L <= HOY ? valora(previa, datos) : { d: 'avanza', por: 'Previsión: se ajustará con lo que registres.', prevision: true }) : { d: 'avanza', por: 'Primera semana: partimos de tu nivel actual.' };
      // La subida adelanta la curva, pero no el máximo final ni el tope de aumento semanal.
      const x = SUBE ** sub.filter(d => d < L).length, o0 = interpola(k, vol), obj = Math.min(o0 * x, Math.max(P, o0)), l1 = interpola(k, lar);
      if (juicio.d === 'avanza' && sub.includes(L - 7)) juicio.por = 'Subes un poco de nivel, como elegiste. ' + juicio.por;
      if (juicio.d === 'baja') ref = Math.max(n * 2, ref * .8);
      let carga = !w || juicio.d !== 'avanza' ? Math.min(obj, ref) : Math.min(obj, Math.max(ref * 1.1, ref + 1));
      if (!w) carga = s0;
      let V = carga;
      if (descarga) V = ref * .75; else if (k === 2) V = ref * .8; else if (k === 1) V = ref * .55; else ref = carga;

      const hito = k === 34 + E && k < K ? 10 : k === 18 + E && k < K ? 21.1 : 0;
      let ev = !descarga ? '' : hito ? 'hito' : k % 8 === 2 ? 'test' : 'control';
      if (w === 1 && k > 6 && !descarga) ev = 'test';
      const caminar = !perfil.seguido && w < CAMINA.length ? CAMINA[w] : null;
      const S = [];
      if (k === 0) {
        perfil.dias.filter(d => L + d <= carrera - 2 && L + d >= ini0).slice(-2).forEach(d => S.push({ d: L + d, tipo: 'rodaje', km: Math.min(4, tope(L + d)), nombre: 'Activación', que: 'Muy suave, con 3 aceleraciones cortas. Solo para soltar las piernas.', rpe: '2–3' }));
        S.push({ d: carrera, tipo: 'carrera', km: 42.2, nombre: perfil.carrera || 'Maratón', que: 'Sal más lento de lo que te pide el cuerpo. Hasta el km 30 deberías poder hablar a ratos.', rpe: '' });
      } else {
        const cuota = (f === 'Maratón' ? CUOTA_M : f === 'Media maratón' || f === 'Consolidación' ? CUOTA_H : CUOTA)[n];
        let Lk = Math.min(Math.min(l1 * x, Math.max(31, l1)) * (descarga ? .8 : 1), Math.max(V * cuota, V / n));
        if (k === 2) Lk = Math.min(20, Lk); if (k === 1) Lk = Math.min(12, Lk);
        const dL = L + dl, topL = tope(dL);
        const larga = redondo(Math.min(Math.max(2, Lk), topL)), resto = Math.max(0, V - larga) / (n - 1);
        // Dos días de fuerza lo más separados posible; nunca la víspera de la tirada larga ni en las dos últimas semanas.
        let apto = k > 2 ? perfil.dias.filter(d => d !== dl && (d + 1) % 7 !== dl) : [];
        if (apto.length > 2) apto = apto.filter(d => d !== (dl + 1) % 7);
        const par = apto.length < 2 || k <= 6 ? apto.slice(-1) : [apto[0], apto.at(-1)], letra = d => !par.includes(d) ? '' : par.length > 1 ? 'AB'[par.indexOf(d)] : 'AB'[w % 2];
        for (const d of perfil.dias) {
          const D = L + d, top = tope(D);
          if (d === dl) {
            const mm = f === 'Maratón' && !descarga && k % 2 && larga >= 16;
            let s = { d: D, tipo: 'larga', km: larga, nombre: 'Tirada larga', rpe: '4–5', que: mm ? `Suave, y los últimos ${Math.round(larga * .2)} km a tu ritmo de maratón. Ensaya lo que comerás y beberás.` : larga >= 15 ? 'Suave de principio a fin. Come y bebe durante la carrera para entrenar también el estómago.' : 'Suave de principio a fin. Debes poder hablar en frases completas.' };
            if (hito && topL >= hito) s = { ...s, tipo: 'hito', km: hito, nombre: hito === 10 ? '10 km de prueba' : 'Media maratón de prueba', rpe: '8–9', que: 'En una carrera popular o por tu cuenta. Empieza controlado y acaba fuerte. Anota el resultado en Progreso.' };
            else if (hito) s.que += ` El hito de ${hito === 10 ? '10' : '21,1'} km espera: aún quedaría por encima de tu tope de distancia.`;
            S.push(s);
          } else {
            const km = redondo(Math.min(Math.max(2, resto), top, Math.max(larga, 2)));
            let s = { d: D, tipo: 'rodaje', km, nombre: 'Rodaje suave', rpe: '3–4', que: 'A ritmo de conversación. Si no puedes hablar, afloja.' };
            if (d === cand && k > 1) {
              const T = [5, 3, 2].find(t => t + 2 <= top);
              if (ev === 'test' && T) s = { ...s, tipo: 'test', km: T + 2, testKm: T, nombre: `Test de ${T} km`, rpe: '8–9', que: `1,5 km suaves. ${T} km lo más rápido que puedas mantener parejo. Medio km caminando o muy suave. Anota el tiempo en Progreso.` };
              else if (ev === 'control' || ev === 'test') s = { ...s, tipo: 'control', nombre: 'Control suave', que: 'Rodaje suave por tu recorrido de siempre, con el mismo esfuerzo percibido. Compararemos el ritmo.' };
              else if (!descarga && !caminar) { const q = calidad(f, w, km); s = { ...s, tipo: 'calidad', nombre: q[0], que: q[1], rpe: q[2] }; }
            }
            s.fuerza = letra(d);
            S.push(s);
          }
        }
        if (caminar) for (const s of S) if (['rodaje', 'larga', 'control'].includes(s.tipo)) s.que = `Alterna ${caminar[0]} min de trote suave y ${caminar[1]} min caminando hasta completar la distancia.`;
      }
      const sesiones = S.filter(s => s.d >= ini0).map(s => {
        const id = iso(s.d), a = datos.movs?.[id]?.a;
        return { ...s, id, fecha: a || id, d: a ? dia(a) : s.d, movida: !!a };
      }).sort((a, b) => a.d - b.d);
      for (const s of sesiones) if (s.fuerza && sesiones.some(x => x.d === s.d + 1 && ['larga', 'hito', 'carrera'].includes(x.tipo))) s.fuerza = '';
      // Lo previsto de hoy en adelante alimenta el tope de las semanas siguientes.
      for (const s of sesiones) if (s.d >= HOY && !datos.sesiones[s.id] && s.tipo !== 'carrera') hist.push([s.d, s.km]);
      const sem = { w, k, ini: iso(L), fase: f, descarga, ev, juicio, sesiones, km: +sesiones.reduce((a, s) => a + s.km, 0).toFixed(1) };
      if (ev === 'test' && !sesiones.some(s => s.tipo === 'test')) sem.ev = sesiones.some(s => s.tipo === 'control') ? 'control' : '';
      sem.extra = diaExtra(sem, dl, ini0, datos);
      semanas.push(sem); previa = sem;
    }
    const maxLarga = Math.max(0, ...semanas.flatMap(s => s.sesiones).filter(s => s.tipo === 'larga').map(s => s.km));
    return { semanas, K, maxLarga };
  }

  // Día opcional solo de fuerza, en un día sin carrera. Deja al menos otro de descanso total y nunca es víspera de tirada larga.
  // No hay en semanas de descarga ni en las seis últimas. Si ya se hizo, se queda en el día en que se hizo.
  function diaExtra(sem, dl, ini0, datos) {
    const L = dia(sem.ini), hecho = Object.values(datos.fuerzas || {}).find(r => r.v === 'C' && lunes(dia(r.fecha)) === L);
    if (hecho) return hecho.fecha;
    if (sem.descarga || sem.k <= 6 || !sem.sesiones.length) return '';
    const en = d => sem.sesiones.find(s => s.d === d), libres = [0, 1, 2, 3, 4, 5, 6].map(i => L + i).filter(d => !en(d));
    if (libres.length < 2) return '';
    const dura = s => s && ['larga', 'hito', 'carrera'].includes(s.tipo), pena = d => (dura(en(d - 1)) ? 2 : 0) + (['calidad', 'test'].includes(en(d + 1)?.tipo) ? 2 : 0) + (en(d - 1)?.fuerza ? 1 : 0) + (en(d + 1)?.fuerza ? 1 : 0);
    const d = libres.filter(d => d >= ini0 && !dura(en(d + 1)) && (d + 1 - L !== 7 || dl !== 0)).sort((a, b) => pena(a) - pena(b) || a - b)[0];
    return d === undefined ? '' : iso(d);
  }

  // Fuerza: el nivel depende de lo hecho, no del calendario. 0 aprender, 1 ganar fuerza, 2 saltos suaves.
  function nivelFuerza(datos, D) {
    const R = Object.values(datos.fuerzas || {}).filter(r => r.v !== 'C' && dia(r.fecha) < D).sort((a, b) => a.fecha < b.fecha ? -1 : 1), u = R.slice(-3);
    if (R.length < 8 || R.filter(r => D - dia(r.fecha) <= 42).length < 2) return 0;
    const duro = u.filter(r => r.rpe >= 7.5).length >= 2;
    const molesta = Object.entries(datos.chequeos).some(([f, c]) => D - dia(f) >= 0 && D - dia(f) <= 14 && (c.dolor !== 'no' || c.alarma));
    if (R.length >= 20 && !molesta && u.every(r => r.rpe < 7.5)) return 2;
    return R.length >= 20 || !duro ? 1 : 0;
  }
  // Qué toca en una sesión con fuerza: etapa y si va la versión corta
  function fuerza(s, sem, datos) {
    if (!s.fuerza || s.tipo === 'descanso') return null;
    const n = nivelFuerza(datos, s.d), mantiene = sem.k <= 17 && n > 0;
    return { v: s.fuerza, etapa: mantiene ? 'mantener' : ['aprender', 'fuerza', 'saltos'][n], corta: mantiene || sem.descarga };
  }

  // Ajuste del día según cómo te sientes
  function ajusta(s, c) {
    const F = fisico(c), M = mental(c), o = { ...s };
    const res = (nivel, titulo, por, cambio = {}, forzado = false) => ({ nivel, titulo, por, forzado, F, M, sesion: { ...o, ...cambio } });
    const suave = (x, que, fuerza = '') => ({ sinRitmo: true, fuerza, tipo: 'rodaje', nombre: 'Rodaje suave', km: redondo(Math.max(1.5, s.km * x)), rpe: '3–4', que });
    const paro = que => ({ tipo: 'descanso', nombre: 'Descanso', km: 0, rpe: '', que });
    if (c.alarma) return res('alto', 'Hoy no se entrena', 'Fiebre, dolor en el pecho, mareo o falta de aire anormal no se entrenan. Consulta a un médico antes de volver. Si el dolor en el pecho o la falta de aire son intensos o están ocurriendo ahora, llama al 112.', paro('Descansa y busca atención médica.'), true);
    if (c.dolor === 'cambia') return res('alto', 'Hoy no se corre', 'Un dolor que te cambia la zancada puede acabar en lesión. Si sigue dentro de unos días, consulta a un fisio o a un médico.', paro('Si no duele, puedes caminar, nadar o pedalear suave.'), true);
    if (s.tipo === 'carrera') return res(F < 3 || M < 2.5 ? 'baja' : 'igual', 'Día de carrera', F < 3 ? 'Llegas con menos energía de la ideal. Sal más conservador y decide en el km 10.' : M < 2.5 ? 'Los nervios suben la sensación de esfuerzo. Los primeros kilómetros te parecerán más duros de lo que son.' : 'Llegas bien. Respeta tu ritmo de salida.');
    if (F < 2 || F < 3 && M < 2.5) return res('alto', 'Hoy toca recuperar', F < 2 ? 'Tu cuerpo está muy cargado. Entrenar encima no suma.' : 'Hoy coinciden el cansancio físico y el mental.', paro('Camina 20–30 minutos si te apetece. No recuperes esta sesión otro día.'));
    if (c.dolor === 'leve') return res('baja', 'Sesión recortada por la molestia', 'Hay una molestia leve: menos distancia y nada de intensidad. Para si aumenta.', suave(.6, 'Muy suave y en terreno llano. Si la molestia crece o cambia tu zancada, vuelve caminando.'));
    if (F < 3) return res('baja', 'Sesión más corta y suave', 'Físicamente estás por debajo de lo normal. Se recorta la distancia y se quita la intensidad.', suave(.7, 'A ritmo de conversación, sin mirar el reloj.'));
    if (M < 2.5) return res('mente', 'Mismo cuerpo, menos presión', 'Tu cuerpo está bien; la cabeza, cansada. Eso hace que el mismo ritmo cueste más, así que hoy se quitan los objetivos de ritmo.', suave(M < 2 ? .8 : 1, 'Sin reloj ni ritmo objetivo. Compromiso mínimo: 15 minutos. Después decides si sigues.', s.fuerza));
    if (F >= 4 && M >= 4) return res('igual', 'Adelante con la sesión', 'Estás en un buen día. Disfrútalo, pero no añadas kilómetros.');
    return res('igual', 'Adelante con la sesión', 'Tu estado permite hacer lo previsto.');
  }

  const riegel = (seg, d1, d2, e = 1.06) => seg * Math.pow(d2 / d1, e);
  return { dia, iso, ds, lunes, hoy, media, genera, propone, fuerza, ajusta, valora, fisico, mental, largaReciente, riegel, TOPE };
})();
