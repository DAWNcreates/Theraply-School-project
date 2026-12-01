@echo off
rem Lance la demo du pipeline de test (serveur local + navigateur).
cd /d "%~dp0..\.."
node tests\demo\serve.mjs
