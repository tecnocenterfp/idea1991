#!/bin/bash
# Entrypoint para asegurar permisos correctos en el volumen de datos
set -e

# Asegurar que el usuario odoo es dueño del directorio de datos
if [ "$(id -u)" = "0" ]; then
    chown -R odoo:odoo /var/lib/odoo /mnt/extra-addons
    exec gosu odoo "$@"
fi

exec "$@"
