"""Pasa tus carreras de Garmin a Maratón 2028. Solo lee de Garmin y solo escribe en tu propia cuenta de la app.

  python sincroniza.py configurar   guarda la clave de Garmin y entra en tu cuenta (una vez)
  python sincroniza.py una          revisa una vez y termina
  python sincroniza.py arranque     hace que se abra solo al iniciar sesión en Windows
  python sincroniza.py carpeta RUTA deja además en esa carpeta un CSV con tus actividades (opcional)
  python sincroniza.py              revisa cada 15 minutos

No necesita instalar nada más que Python 3.9 o posterior.
"""
import csv, getpass, io, json, math, os, socket, struct, subprocess, sys, time, zipfile
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib import error, parse, request

GARMIN = 'https://personal.connectapi.garmin.com'
LOGIN = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword'
RENUEVA = 'https://securetoken.googleapis.com/v1/token'
# Datos públicos de la web, los mismos de config.js: identifican el proyecto, no dan acceso.
CLAVE_WEB = 'AIzaSyD3yjrKQ5yJpViR95n_GMClXcjOnS7CXqc'
BASE = 'https://firestore.googleapis.com/v1/projects/marathon-2028/databases/(default)/documents'
CARPETA = Path.home() / '.maraton-garmin'      # fuera de OneDrive y del repositorio
CADA, DIAS, PUERTO = 15 * 60, 7, 48613


class Aviso(Exception):
    """Problema que la persona tiene que resolver."""


class Espera(Exception):
    def __init__(self, seg):
        self.seg = seg


class Http(Exception):
    def __init__(self, codigo, cuerpo, espera=None):
        super().__init__(f'HTTP {codigo}')          # sin cuerpo ni dirección: no deben acabar en el registro
        self.codigo, self.cuerpo, self.espera = codigo, cuerpo, espera


def pide(url, datos=None, cab=None, metodo=None):
    q = request.Request(url, data=datos, headers={'User-Agent': 'maraton-garmin/1.0', 'Accept': '*/*', **(cab or {})}, method=metodo)
    try:
        with request.urlopen(q, timeout=30) as r:
            return r.read()
    except error.HTTPError as e:
        ra = e.headers.get('Retry-After', '')
        raise Http(e.code, e.read()[:2000], int(ra) if ra.isdigit() else None) from None


def lee(nombre, falta=None):
    try:
        return json.loads((CARPETA / nombre).read_text('utf-8'))
    except (FileNotFoundError, ValueError):
        return falta


def guarda(nombre, v):
    CARPETA.mkdir(mode=0o700, exist_ok=True)
    t = CARPETA / (nombre + '.nuevo')
    with os.fdopen(os.open(t, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w', encoding='utf-8') as f:
        json.dump(v, f)
    os.replace(t, CARPETA / nombre)


def anota(t):
    t = f'{datetime.now():%Y-%m-%d %H:%M} {t}'
    if sys.stdout:
        print(t, flush=True)
    CARPETA.mkdir(mode=0o700, exist_ok=True)
    f = CARPETA / 'registro.txt'
    viejo = f.read_text('utf-8').splitlines()[-300:] if f.exists() else []
    f.write_text('\n'.join(viejo + [t]) + '\n', 'utf-8')


# ---------- Garmin ----------
class Garmin:
    def __init__(self, clave):
        self.clave, self.token, self.hasta = clave, None, 0

    def renueva(self):
        try:
            self.token = pide(GARMIN + '/personalapitoken-service/personal-api/personal-api-key/token', b'', {'Authorization': 'ApiKey ' + self.clave}, 'POST').decode().strip()
        except Http as e:
            if e.codigo in (400, 401, 403):
                raise Aviso('Garmin no acepta la clave: puede haber caducado. Crea otra y vuelve a configurar el programa.') from None
            raise
        self.hasta = time.time() + 20 * 3600        # Garmin da 24 horas

    def trae(self, ruta, **p):
        if time.time() > self.hasta:
            self.renueva()
        url = GARMIN + ruta + ('?' + parse.urlencode(p) if p else '')
        try:
            return pide(url, cab={'Authorization': 'Bearer ' + self.token})
        except Http as e:
            if e.codigo != 401:
                raise
        self.renueva()
        return pide(url, cab={'Authorization': 'Bearer ' + self.token})


# ---------- Tu cuenta en la app ----------
class Cuenta:
    def __init__(self, renovador):
        self.renovador, self.token, self.hasta, self.uid = renovador, None, 0, None

    def cab(self):
        if time.time() > self.hasta:
            try:
                r = json.loads(pide(RENUEVA + '?key=' + CLAVE_WEB, parse.urlencode({'grant_type': 'refresh_token', 'refresh_token': self.renovador}).encode(), {'Content-Type': 'application/x-www-form-urlencoded'}))
            except Http as e:
                if e.codigo in (400, 401, 403):
                    raise Aviso('La sesión de la app ha caducado. Vuelve a configurar el programa.') from None
                raise
            self.token, self.uid, self.hasta = r['id_token'], r['user_id'], time.time() + int(r['expires_in']) - 300
            if r['refresh_token'] != self.renovador:
                self.renovador = r['refresh_token']
                guarda('cuenta.json', {'renovador': self.renovador})
        return {'Authorization': 'Bearer ' + self.token, 'Content-Type': 'application/json'}

    @staticmethod
    def campos(d):
        def v(x):
            return {'booleanValue': x} if isinstance(x, bool) else {'integerValue': str(x)} if isinstance(x, int) else {'doubleValue': x} if isinstance(x, float) else {'stringValue': x}
        return json.dumps({'fields': {k: v(x) for k, x in d.items()}}).encode()

    def crea(self, i, d):
        """Crea la carrera pendiente. Si ya existe no la toca: puede que ya la hayas revisado."""
        c = self.cab()
        try:
            pide(f'{BASE}/usuarios/{self.uid}/garmin?documentId={i}', self.campos(d), c, 'POST')
            return True
        except Http as e:
            if e.codigo == 409:
                return False
            raise

    def completa(self, i, d):
        """Añade campos a una carrera que ya está en la app, sin tocar los demás. Si no está, no la crea."""
        c = self.cab()
        q = parse.urlencode([('updateMask.fieldPaths', k) for k in d] + [('currentDocument.exists', 'true')])
        try:
            pide(f'{BASE}/usuarios/{self.uid}/garmin/{i}?{q}', self.campos(d), c, 'PATCH')
            return True
        except Http as e:
            if e.codigo in (400, 404, 409):
                return False
            raise

    def estado(self, texto=''):
        c = self.cab()
        pide(f'{BASE}/usuarios/{self.uid}/datos/garmin', self.campos({'ts': int(time.time() * 1000), 'error': texto}), c, 'PATCH')


# ---------- Dibujo de la ruta: mismo cálculo que archivo.js ----------
def puntos_fit(b):
    p, fin, defs, G = b[0], min(len(b), b[0] + struct.unpack_from('<I', b, 4)[0]), {}, []
    while p < fin:
        c = b[p]; p += 1
        if c & 0x80 or not c & 0x40:
            d = defs[c >> 5 & 3 if c & 0x80 else c & 15]
            if p + d['total'] > len(b):
                break
            if d['msg'] == 20 and 'lat' in d and 'lon' in d:
                a, o = (struct.unpack_from(d['o'] + 'i', b, p + d[k])[0] for k in ('lat', 'lon'))
                if a != 0x7fffffff and o != 0x7fffffff:
                    G.append((a * 180 / 2**31, o * 180 / 2**31))
            p += d['total']
        else:
            o = '>' if b[p + 1] else '<'
            d = {'o': o, 'msg': struct.unpack_from(o + 'H', b, p + 2)[0], 'total': 0}
            n = b[p + 4]; p += 5
            for _ in range(n):
                if b[p + 1] == 4 and b[p] < 2:
                    d['lon' if b[p] else 'lat'] = d['total']
                d['total'] += b[p + 1]; p += 3
            if c & 0x20:
                m = b[p]; p += 1
                for _ in range(m):
                    d['total'] += b[p + 1]; p += 3
            defs[c & 15] = d
    return G


def dibujo(P, recorte=200, tope=120):
    """Forma de la ruta de 0 a 1000, sin lugar ni escala y sin los primeros y últimos 200 m."""
    P = [(a, o) for a, o in P if (a or o) and abs(a) <= 90 and abs(o) <= 180]
    if len(P) < 10:
        return ''
    c = math.cos(math.radians(P[0][0]))
    Q, D = [(o * c * 111320, -a * 111320) for a, o in P], [0]
    for u, w in zip(Q, Q[1:]):
        D.append(D[-1] + math.dist(u, w))
    R = [q for q, d in zip(Q, D) if recorte <= d <= D[-1] - recorte]
    if D[-1] < recorte * 2 + 400 or len(R) < 5:
        return ''
    x0, y0 = min(q[0] for q in R), min(q[1] for q in R)
    t = max(max(q[0] for q in R) - x0, max(q[1] for q in R) - y0)
    if t < 30:
        return ''
    N, e = [((x - x0) / t * 1000, (y - y0) / t * 1000) for x, y in R], 3
    while True:
        si, pila = {0, len(N) - 1}, [(0, len(N) - 1)]
        while pila:
            i, j = pila.pop()
            (ax, ay), dx, dy = N[i], N[j][0] - N[i][0], N[j][1] - N[i][1]
            l, m, k = dx * dx + dy * dy, 0, 0
            for q in range(i + 1, j):
                u = max(0, min(1, ((N[q][0] - ax) * dx + (N[q][1] - ay) * dy) / l)) if l else 0
                h = math.hypot(N[q][0] - ax - u * dx, N[q][1] - ay - u * dy)
                if h > m:
                    m, k = h, q
            if m > e:
                si.add(k); pila += [(i, k), (k, j)]
        if len(si) <= tope:
            break
        e *= 1.5
    return ' '.join(f'{math.floor(N[i][0] + .5)},{math.floor(N[i][1] + .5)}' for i in sorted(si)) if len(si) > 2 else ''


def ruta(garmin, i):
    """La ruta es un extra: si no se puede leer, la carrera se pasa sin ella."""
    try:
        with zipfile.ZipFile(io.BytesIO(garmin.trae(f'/download-service/files/activity/{i}'))) as z:
            f = next((x for x in z.infolist() if x.filename.lower().endswith('.fit') and x.file_size < 40_000_000), None)
            return dibujo(puntos_fit(z.read(f))) if f else ''
    except Http as e:
        if e.codigo == 429:
            raise
    except (zipfile.BadZipFile, KeyError, IndexError, struct.error, OSError):
        pass
    return ''


# ---------- Pulso ----------
def zonas(garmin, estricto=False):
    """Inicio de las 5 zonas de carrera y pulso máximo que usa Garmin: "98,117,…". Vacío si no se pueden leer."""
    try:
        L = json.loads(garmin.trae('/biometric-service/heartRateZones/v2') or b'[]')
        z = next((x for d in ('RUNNING', 'DEFAULT') for x in L if x.get('sport') == d), None)
        v = [int(z[k]) for k in ('zone1Floor', 'zone2Floor', 'zone3Floor', 'zone4Floor', 'zone5Floor', 'maxHeartRateUsed')]
        return ','.join(map(str, v)) if 30 < v[0] and v == sorted(set(v)) and v[-1] < 250 else ''
    except Http as e:
        if e.codigo == 429 or estricto and e.codigo >= 500:     # fallo pasajero: se repetirá en la siguiente revisión
            raise
    except (ValueError, KeyError, TypeError, AttributeError):
        pass
    return ''


def pulso(a, z):
    m, x = a.get('averageHR') or 0, a.get('maxHR') or 0
    if not 30 < m < 250:
        return {}
    d = {'fc': round(m), 'fcMax': round(x) if m <= x < 260 else 0}
    t = [int(round(a.get(f'hrTimeInZone_{n}') or 0)) for n in range(1, 6)]
    if sum(t):
        d['fcSeg'] = ','.join(map(str, t))
    if z:
        d['fcZonas'] = z
    return d


# ---------- Trabajo ----------
def lista(garmin, dias, limite):
    L = json.loads(garmin.trae('/activitylist-service/activities/search/activities', activityType='running', startDate=str(date.today() - timedelta(days=dias)), start=0, limit=limite) or b'[]')
    return L if isinstance(L, list) else []


def recupera(garmin, cuenta):
    """Una sola vez: añade el pulso a las carreras que se pasaron antes de que el programa lo leyera."""
    if lee('pulso.json'):
        return
    z, n = zonas(garmin, True), 0
    for a in lista(garmin, 60, 100):
        d = pulso(a, z)
        if d and isinstance(a.get('activityId'), int):
            n += cuenta.completa(a['activityId'], d)
    guarda('pulso.json', {'hecho': True})
    if n:
        anota(f'Pulso añadido a {n} carrera{"" if n == 1 else "s"} que ya estaba{"" if n == 1 else "n"} en la app.')


def revisa(garmin, cuenta):
    hechas = lee('vistas.json', [])
    nuevas, z = 0, None
    for a in reversed(lista(garmin, DIAS, 30)):
        i, km, seg = a.get('activityId'), (a.get('distance') or 0) / 1000, a.get('duration') or 0
        if not isinstance(i, int) or i in hechas:
            continue
        if km >= .1 and seg > 0:
            d = {'fecha': a['startTimeLocal'][:10], 'km': round(float(km), 2), 'seg': int(round(seg)), 'visto': False}
            if a.get('averageHR'):
                z = zonas(garmin) if z is None else z
                d.update(pulso(a, z))
            t = ruta(garmin, i)
            if t:
                d['ruta'] = t
            nuevas += cuenta.crea(i, d)
        hechas = (hechas + [i])[-300:]
        guarda('vistas.json', hechas)
    return nuevas


def exporta(garmin):
    """Si se ha elegido carpeta, deja en ella un CSV con las actividades de todo tipo de los últimos 60 días.
    Sin títulos ni lugares. Un fallo aquí no detiene el envío a la app."""
    c = lee('exporta.json')
    if not c:
        return
    try:
        L = json.loads(garmin.trae('/activitylist-service/activities/search/activities', startDate=str(date.today() - timedelta(days=60)), start=0, limit=200) or b'[]')
        t = io.StringIO()
        w = csv.writer(t, lineterminator='\n')
        w.writerow(['Activity Type', 'Date', 'Distance', 'Time', 'Avg HR'])
        for a in sorted(L, key=lambda a: a['startTimeLocal']):
            s = int(round(a.get('duration') or 0))
            w.writerow([(a.get('activityType') or {}).get('typeKey', 'other'), a['startTimeLocal'][:19].replace('T', ' '),
                        f"{(a.get('distance') or 0) / 1000:.2f}", f'{s // 3600:02d}:{s // 60 % 60:02d}:{s % 60:02d}',
                        round(a['averageHR']) if a.get('averageHR') else '--'])
        f = Path(c['carpeta']) / 'garmin-auto.csv'
        nuevo = t.getvalue().encode('utf-8')
        if f.exists() and f.read_bytes() == nuevo:      # sin cambios no se reescribe: OneDrive no tiene que sincronizar
            return
        f.parent.mkdir(parents=True, exist_ok=True)
        tmp = f.with_name(f.name + '.nuevo')
        tmp.write_bytes(nuevo)
        os.replace(tmp, f)
    except Http as e:
        if e.codigo == 429:
            raise
        anota(f'No se ha podido escribir el CSV (error {e.codigo}).')
    except (error.URLError, OSError, ValueError, KeyError, TypeError, AttributeError) as e:
        anota(f'No se ha podido escribir el CSV ({type(e).__name__}).')


def ciclo(garmin, cuenta):
    """Una revisión. Devuelve los segundos hasta la siguiente."""
    texto, espera = '', CADA
    try:
        recupera(garmin, cuenta)
        n = revisa(garmin, cuenta)
        if n:
            anota(f'{n} carrera{"s" if n > 1 else ""} nueva{"s" if n > 1 else ""} en la app.')
        exporta(garmin)
    except Aviso as e:
        texto, espera = str(e), 6 * 3600
    except Http as e:
        if e.codigo == 429:
            espera = max(CADA, min(e.espera or 3600, 6 * 3600))
        anota(f'No se ha podido revisar (error {e.codigo}). Se repetirá en {espera // 60} min.')
        return espera
    except (error.URLError, OSError):
        anota('Sin conexión. Se repetirá en 15 min.')
        return espera
    except (ValueError, KeyError, TypeError) as e:
        texto = 'Garmin ha respondido algo inesperado.'
        anota(f'{texto} ({type(e).__name__})')
    if texto:
        anota(texto)
    try:
        cuenta.estado(texto)
    except Aviso as e:
        anota(str(e))
        espera = 6 * 3600
    except (Http, error.URLError, OSError):
        pass
    return espera


def copiado():
    """Texto del portapapeles, o vacío si no se puede leer."""
    try:
        return subprocess.run(['powershell', '-NoProfile', '-Command', 'Get-Clipboard -Raw'], capture_output=True, text=True, timeout=20).stdout.strip()
    except (OSError, subprocess.SubprocessError, UnicodeDecodeError):
        return ''


def pide_oculto(texto):
    """Como getpass, pero con un asterisco por letra para que se vea que está escribiendo."""
    if os.name != 'nt' or not sys.stdin.isatty():
        return getpass.getpass(texto)
    import msvcrt
    print(texto, end='', flush=True)
    t, cola = '', []
    while True:
        c = cola.pop() if cola else msvcrt.getwch()
        if c in '\r\n':
            print()
            return t
        if c == '\x03':
            raise KeyboardInterrupt
        if c in '\x00\xe0' and msvcrt.kbhit():       # flechas y teclas de función llegan en dos partes; «à» usa el mismo código
            d = msvcrt.getwch()
            if c == '\x00' or d in 'HPKMGOIQRS':
                continue
            cola.append(d)
        if c == '\x08':
            if t:
                t = t[:-1]
                print('\b \b', end='', flush=True)
        elif c >= ' ':
            t += c
            print('*', end='', flush=True)


def pide_clave():
    print('No hace falta pegar la clave de Garmin en esta ventana.')
    for _ in range(3):
        input('Cópiala ahora (Ctrl+C) y después pulsa Intro aquí: ')
        c = copiado()
        if len(c) >= 16 and len(c.split()) == 1 and not c.startswith('http'):
            print(f'Leída una clave de {len(c)} caracteres.')
            return c
        print('Lo que has copiado no parece una clave. Vuelve a copiarla.\n')
    sys.exit('No se ha podido leer la clave. No se ha guardado nada.')


def configura():
    clave = pide_clave()
    Garmin(clave).renueva()
    print('Garmin acepta la clave.\n')
    correo = input('Correo de tu cuenta en Maratón 2028: ').strip()
    k = pide_oculto('Contraseña de esa cuenta (verás asteriscos; no se guarda): ')
    try:
        r = json.loads(pide(LOGIN + '?key=' + CLAVE_WEB, json.dumps({'email': correo, 'password': k, 'returnSecureToken': True}).encode(), {'Content-Type': 'application/json'}))
    except Http as e:
        sys.exit('El correo o la contraseña no coinciden.' if e.codigo == 400 else f'No se ha podido entrar (error {e.codigo}).')
    guarda('garmin.json', {'clave': clave})
    guarda('cuenta.json', {'renovador': r['refreshToken']})
    print(f'\nListo. Guardado en {CARPETA}. Prueba ahora: python sincroniza.py una')


def arranque():
    d = Path(os.environ['APPDATA']) / 'Microsoft/Windows/Start Menu/Programs/Startup'
    w = Path(sys.executable).with_name('pythonw.exe')
    (d / 'maraton-garmin.cmd').write_text(f'@echo off\nchcp 65001 >nul\nstart "" "{w if w.exists() else sys.executable}" "{Path(__file__).resolve()}"\n', 'utf-8')
    print(f'Se abrirá solo al iniciar sesión. Para quitarlo, borra maraton-garmin.cmd de {d}')


def main():
    orden = sys.argv[1] if len(sys.argv) > 1 else ''
    if orden not in ('', 'una', 'configurar', 'arranque', 'carpeta'):
        sys.exit(__doc__)
    if orden == 'carpeta':
        if len(sys.argv) != 3:
            sys.exit('Uso: python sincroniza.py carpeta "RUTA"')
        d = Path(sys.argv[2]).resolve()
        if not d.is_dir():
            sys.exit('Esa carpeta no existe. No se ha cambiado nada.')
        guarda('exporta.json', {'carpeta': str(d)})
        return print(f'El CSV se escribirá en {d}. Prueba ahora: python sincroniza.py una')
    if orden == 'arranque':
        return arranque()
    if orden == 'configurar':
        try:
            return configura()
        except Aviso as e:
            sys.exit(str(e))
        except Http as e:
            sys.exit(f'El servicio ha respondido con un error ({e.codigo}). Inténtalo más tarde.')
        except (error.URLError, OSError):
            sys.exit('No hay conexión.')
    g, c = lee('garmin.json'), lee('cuenta.json')
    if not g or not c:
        sys.exit('Falta configurar: python sincroniza.py configurar')
    unico = socket.socket()                          # evita dos copias a la vez
    try:
        unico.bind(('127.0.0.1', PUERTO))
    except OSError:
        sys.exit('El programa ya está en marcha en este PC.')
    garmin, cuenta = Garmin(g['clave']), Cuenta(c['renovador'])
    if orden == 'una':
        ciclo(garmin, cuenta)
        print('Revisión terminada. Mira la app; si algo ha fallado, sale arriba.')
        return
    anota('En marcha: una revisión cada 15 minutos.')
    while True:
        time.sleep(ciclo(garmin, cuenta))


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        sys.exit('\nCancelado.')
