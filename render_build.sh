#!/usr/bin/env bash
# exit on error
set -o errexit

npm install
npm run build

pipenv install

pipenv run upgrade

# Crea las 6 pistas del club la primera vez (no hace nada si ya existen)
pipenv run flask seed-courts
