#!/bin/bash
# Entrypoint para asegurar permisos correctos en el volumen de datos
set -e

# Asegurar que el usuario odoo es dueño del directorio de datos y que existan los directorios necesarios
if [ "$(id -u)" = "0" ]; then
    mkdir -p /var/lib/odoo /opt/odoo-custom-addons
    chown -R odoo:odoo /var/lib/odoo /opt/odoo-custom-addons
    exec gosu odoo "$@"
fi

exec "$@"
