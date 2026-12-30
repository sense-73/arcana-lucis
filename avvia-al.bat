@echo off
rem a.l. arcana lucis - avvio in locale per lo sviluppo (Windows).
rem Doppio clic su questo file: alla prima esecuzione installa i componenti,
rem poi avvia l'app. Va tenuto nella cartella principale di a.l. arcana lucis.
rem Ogni passo viene mostrato a schermo e salvato in avvio-log.txt;
rem la finestra resta sempre aperta alla fine, per leggere i messaggi.

setlocal
title a.l. arcana lucis
cd /d "%~dp0"
set "LOG=%~dp0avvio-log.txt"
echo a.l. arcana lucis - avvio del %date% %time% > "%LOG%"

echo Cartella: %cd%
echo Cartella: %cd%>> "%LOG%"

if not exist "package.json" goto nopackage

rem Il catalogo ha cambiato nome: se c'e' ancora quello vecchio, lo rinomina.
if exist "data\catalogo-imagelab.json" ren "data\catalogo-imagelab.json" "catalogo-al.json"

where node >nul 2>nul
if errorlevel 1 goto nonode
for /f "delims=" %%v in ('node -v') do set "NODEV=%%v"
echo Node.js: %NODEV%
echo Node.js: %NODEV%>> "%LOG%"

where npm >nul 2>nul
if errorlevel 1 goto nonpm

if exist "node_modules\electron\package.json" goto avvio

echo.
echo Prima esecuzione: installo i componenti necessari...
echo Installazione componenti>> "%LOG%"
call npm install --no-audit --no-fund >> "%LOG%" 2>&1
if errorlevel 1 goto noinstall
if not exist "node_modules\electron\package.json" goto noinstall
echo Componenti installati.

:avvio
echo.
if not exist "node_modules\electron\dist" echo Al primo avvio Electron scarica il suo programma, circa 100 MB: attendi qualche minuto.
echo Avvio di a.l. arcana lucis... questa finestra resta aperta finche' l'app e' in uso.
echo Avvio app>> "%LOG%"
call npm start >> "%LOG%" 2>&1
echo.
echo a.l. arcana lucis si e' chiusa. Codice di uscita: %errorlevel%
echo Codice di uscita: %errorlevel%>> "%LOG%"
goto fine

:nopackage
echo ERRORE: in questa cartella non c'e' il progetto a.l. arcana lucis.
echo Estrai prima lo zip in una cartella, poi esegui questo file da li'.
echo ERRORE: package.json mancante>> "%LOG%"
goto fine

:nonode
echo ERRORE: Node.js non trovato.
echo Scaricalo da https://nodejs.org - versione LTS - installalo e riprova.
echo ERRORE: node non trovato>> "%LOG%"
goto fine

:nonpm
echo ERRORE: npm non trovato. Reinstalla Node.js da https://nodejs.org
echo ERRORE: npm non trovato>> "%LOG%"
goto fine

:noinstall
echo ERRORE: installazione dei componenti non riuscita.
echo I dettagli sono nel file avvio-log.txt in questa cartella.
echo ERRORE: npm install non riuscito>> "%LOG%"
goto fine

:fine
echo.
echo Registro completo: %LOG%
pause
endlocal
