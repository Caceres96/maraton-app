# Carreras de Garmin en la app, solas

`garmin/sincroniza.py` consulta la API personal de Garmin cada 15 minutos y deja tus carreras nuevas en **Hoy**, a falta del esfuerzo. Pasa la fecha, la distancia, el tiempo, el dibujo del recorrido y el pulso (medio, máximo y tiempo en cada zona). Sirve solo para tu cuenta. Solo lee de Garmin y no publica nada en el muro.

Hazlo en el ordenador que está siempre encendido, en PowerShell. Necesita Python 3.9 o posterior.

1. Crea la clave: https://connect.garmin.com/app/settings/personalApiToken . Lee las condiciones, elige un año y cópiala: solo se muestra una vez. No la pegues en ningún chat ni en el vault.
2. Descarga el programa:
   `New-Item -ItemType Directory -Force $HOME\maraton-garmin`
   `Invoke-WebRequest https://caceres96.github.io/maraton-app/garmin/sincroniza.py -OutFile $HOME\maraton-garmin\sincroniza.py`
3. Configúralo: `python $HOME\maraton-garmin\sincroniza.py configurar`
4. Pruébalo: `python $HOME\maraton-garmin\sincroniza.py una`
5. Haz que arranque solo: `python $HOME\maraton-garmin\sincroniza.py arranque`
6. Ponlo en marcha ya: `& "$([Environment]::GetFolderPath('Startup'))\maraton-garmin.cmd"`

## Actualizar el programa

No hace falta otra clave ni configurar de nuevo.

1. Páralo: `Get-CimInstance Win32_Process -Filter "Name LIKE 'python%'" | Where-Object CommandLine -like '*sincroniza.py*' | ForEach-Object { Stop-Process -Id $_.ProcessId }`
2. Descarga la versión nueva: `Invoke-WebRequest https://caceres96.github.io/maraton-app/garmin/sincroniza.py -OutFile $HOME\maraton-garmin\sincroniza.py`
3. Haz los pasos 4 y 6 de arriba.

## Más datos

- **Qué se guarda en ese ordenador:** la clave de Garmin y un permiso de tu cuenta, en `.maraton-garmin`, dentro de tu carpeta de usuario y sin cifrar. La contraseña no se guarda. Quien use tu sesión de Windows podría leerlos.
- **Si caduca la clave:** la app te avisa en Hoy. Crea otra y repite el paso 3.
- **Para cortar el acceso:** borra la clave en la misma página de Garmin.
- **Registro:** `.maraton-garmin\registro.txt`.
