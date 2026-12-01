@echo off
rem Double-click: starts the Theraply portal and opens it in the browser.
cd /d "%~dp0.."
where node >nul 2>nul || (echo Node.js est requis : https://nodejs.org & pause & exit /b 1)
if not exist "maquette\dist\frontend\browser\index.html" (
  echo Premiere fois : construction de la maquette...
  pushd maquette
  call npm install
  call npm run build
  popd
)
node portail\serve.mjs --open
pause
