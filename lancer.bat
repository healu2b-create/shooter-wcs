@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Shooter WCS
where node >nul 2>nul
if errorlevel 1 (
  echo Il manque Node.js. La page de telechargement va s'ouvrir : installe la version LTS, puis relance ce fichier.
  start https://nodejs.org/fr/download
  pause
  exit /b
)
if not exist node_modules\ws (
  echo Premiere utilisation : installation du serveur...
  call npm install --omit=dev
  if errorlevel 1 ( echo L'installation a echoue. Verifie ta connexion. & pause & exit /b )
)
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo Installation de cloudflared, l'outil de Cloudflare qui cree le lien public...
  winget install --id Cloudflare.cloudflared -e
  echo.
  echo C'est installe. Ferme cette fenetre et relance lancer.bat.
  pause
  exit /b
)
start "Serveur Shooter WCS - ne pas fermer" cmd /k node serveur.js
timeout /t 3 >nul
echo.
echo Le lien a envoyer a tes amis est l'adresse en trycloudflare.com qui va s'afficher ci-dessous.
echo Il marche tant que les deux fenetres restent ouvertes.
echo.
cloudflared tunnel --url http://localhost:8080
pause
