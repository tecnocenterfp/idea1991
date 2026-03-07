#!/bin/bash

# Configuration
DB_NAME="pistons-demo" # VERIFICA ESTE NOMBRE EN TU SERVIDOR
DB_USER="odoo"

echo "--- Starting Deployment Update ---"

# 1. Pull latest changes from Git
echo "Pulling latest changes..."
git pull origin main

# 2. Build the Odoo image to bake new addons inside
echo "Building Odoo image with new addons..."
docker compose build odoo

# 3. Cleanup stuck module states in Database
echo "Cleaning up any stuck module states..."
docker exec odoo_db psql -U $DB_USER -d $DB_NAME -c "UPDATE ir_module_module SET state='installed' WHERE state IN ('to upgrade', 'to install', 'to remove');"

# 4. Restart with updated image and refresh registry
echo "Restarting Odoo and updating Apps list..."
docker compose up -d
docker exec odoo_app odoo -d $DB_NAME --stop-after-init -u base

echo "--- Deployment Finished Successfully ---"
echo "Please refresh your browser (Ctrl+F5) at https://purosistema.162.245.186.107.nip.io"
