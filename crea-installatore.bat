@echo off
rem a.l. arcana lucis - crea il file di installazione per Windows.
rem Doppio clic su questo file. Va tenuto nella cartella principale del progetto.
rem Il risultato finisce nella cartella "installatore".

setlocal
title a.l. arcana lucis - crea installatore
cd /d "%~dp0"
set "LOG=%~dp0installatore-log.txt"
echo Creazione installatore del %date% %time% > "%LOG%"

if not exist "package.json" goto nopackage
if exist "data\catalogo-imagelab.json" ren "data\catalogo-imagelab.json" "catalogo-al.json"
if not exist "data\stelle-14.pack" goto nostelle
where npm >nul 2>nul
if errorlevel 1 goto nonode

echo.
echo 1 di 2 - Preparo i componenti. La prima volta servono alcuni minuti...
call npm install --no-audit --no-fund >> "%LOG%" 2>&1
if errorlevel 1 goto noinstall

echo 2 di 2 - Creo l'installatore. Servono alcuni minuti: non chiudere la finestra...
if exist "installatore" rmdir /s /q "installatore"
call npm run installatore >> "%LOG%" 2>&1
if errorlevel 1 goto nobuild
if not exist "installatore\arcana-lucis-installa-*.exe" goto nobuild

echo.
echo FATTO. Il file da installare e' questo:
dir /b "installatore\arcana-lucis-installa-*.exe"
echo.
echo Per pubblicare la versione su GitHub servono tre file di quella cartella:
echo quello che finisce con .exe, quello che finisce con .exe.blockmap e latest.yml.
start "" "%~dp0installatore"
goto fine

:nopackage
echo ERRORE: questo file va messo nella cartella principale del progetto,
echo quella che contiene package.json.
goto fine

:nostelle
echo ERRORE: manca il catalogo delle stelle deboli, data\stelle-14.pack.
echo Copialo nella cartella data e riprova.
goto fine

:nonode
echo ERRORE: Node.js non trovato. Scaricalo da https://nodejs.org, versione LTS.
goto fine

:noinstall
echo ERRORE: preparazione dei componenti non riuscita.
echo Chiudi l'app se e' aperta, controlla la connessione e riprova.
echo Se non basta, mandami il file installatore-log.txt.
goto fine

:nobuild
echo ERRORE: installatore non creato.
echo Mandami il file installatore-log.txt che trovi in questa cartella.
goto fine

:fine
echo.
pause
endlocal
