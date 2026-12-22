@echo off
REM =====================================================
REM  Control de Gastos - compila y arranca la aplicacion
REM  Doble clic en este fichero para ejecutar la app.
REM =====================================================
cd /d "%~dp0"

echo.
echo  [1/2] Compilando...
dir /b /s src\*.java > sources.tmp
javac -encoding UTF-8 -cp lib\sqlite-jdbc-3.55.0.0.jar -d out @sources.tmp
if errorlevel 1 (
    del sources.tmp
    echo.
    echo  ERROR: la compilacion ha fallado. Revisa los mensajes de arriba.
    pause
    exit /b 1
)
del sources.tmp

echo  [2/2] Arrancando servidor...
echo.
echo  ----------------------------------------------------------
echo   App disponible en:  http://localhost:8080
echo   (esta ventana se queda abierta; cierrala para parar)
echo  ----------------------------------------------------------
echo.
java --enable-native-access=ALL-UNNAMED -cp "out;lib\sqlite-jdbc-3.55.0.0.jar" controlgastos.Main

pause