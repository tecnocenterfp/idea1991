#!/bin/bash

# Configuration
DB_NAME="pistons-demo" # VERIFICA ESTE NOMBRE EN TU SERVIDOR
DB_USER="odoo"

echo "--- Starting Deployment Update ---"

# 1. Pull latest changes from Git
echo "Pulling latest changes..."
git pull origin main

# 2. Fix Permissions (Crucial if git pull changes owners)
echo "Fixing permissions..."
docker exec -u root odoo_app chown -R odoo:odoo /opt/odoo-custom-addons

# 3. Cleanup stuck module states in Database
echo "Cleaning up any stuck module states..."
docker exec odoo_db psql -U $DB_USER -d $DB_NAME -c "UPDATE ir_module_module SET state='installed' WHERE state IN ('to upgrade', 'to install', 'to remove');"

# 4. Refresh Module List and Update Base
# This allows Odoo to "see" new modules added to the disk
echo "Updating Apps List (refreshing registry)..."
docker exec odoo_app odoo -d $DB_NAME --stop-after-init -u base

# 5. Restart Odoo to apply Python changes and clear cache
echo "Restarting Odoo container..."
docker restart odoo_app

echo "--- Deployment Finished Successfully ---"
echo "Please refresh your browser (Ctrl+F5) at https://purosistema.162.245.186.107.nip.io"
