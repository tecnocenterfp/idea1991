#!/bin/bash

# Configuration
DB_NAME="pistons-demo"
DB_USER="odoo"
# Pass DB password if needed or use environment
# DB_PASSWORD="odoo_secure_password"

echo "--- Starting Deployment Update ---"

# 1. Pull latest changes from Git
echo "Pulling latest changes..."
git pull origin main

# 2. Cleanup stuck module states in Database
echo "Cleaning up any stuck module states..."
docker exec odoo_db psql -U $DB_USER -d $DB_NAME -c "UPDATE ir_module_module SET state='installed' WHERE state IN ('to upgrade', 'to install', 'to remove');"

# 3. Update Odoo Modules
echo "Updating Odoo core modules..."
docker exec odoo_app odoo -d $DB_NAME --stop-after-init -u universal_core_engine,ubs_pos_interface,ubs_pos_ultra_portal

# 4. Restart Odoo to apply Python changes and clear cache
echo "Restarting Odoo container..."
docker restart odoo_app

echo "--- Deployment Finished Successfully ---"
echo "Please refresh your browser (Ctrl+F5) at https://purosistema.162.245.186.107.nip.io"
