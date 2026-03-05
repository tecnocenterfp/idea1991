# Dockerfile - Odoo desde fuente local
FROM python:3.12-slim-bookworm

ENV DEBIAN_FRONTEND=noninteractive
ENV LANG=C.UTF-8

# Instalar dependencias del sistema
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    pkg-config \
    libpq-dev \
    libldap2-dev \
    libsasl2-dev \
    libssl-dev \
    libjpeg-dev \
    libffi-dev \
    libxml2-dev \
    libxslt1-dev \
    libpng-dev \
    libwebp-dev \
    zlib1g-dev \
    node-less \
    npm \
    git \
    curl \
    gosu \
    fontconfig \
    libx11-6 \
    libxext6 \
    libxrender1 \
    xfonts-75dpi \
    xfonts-base \
    wkhtmltopdf \
    cron \
    gnupg \
    sed \
    && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/postgresql-keyring.gpg \
    && echo "deb [signed-by=/usr/share/keyrings/postgresql-keyring.gpg] http://apt.postgresql.org/pub/repos/apt/ bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update && apt-get install -y --no-install-recommends postgresql-client-17 \
    && rm -rf /var/lib/apt/lists/*

# Actualizar pip, setuptools y wheel
RUN pip install --upgrade pip setuptools wheel

# --- Fuente Local de Odoo ---
# Copiamos la estructura completa necesaria para el setup.py
WORKDIR /opt/odoo
COPY ./requirements.txt /opt/odoo/requirements.txt
COPY ./setup.py /opt/odoo/setup.py
COPY ./MANIFEST.in /opt/odoo/MANIFEST.in
COPY ./setup /opt/odoo/setup
COPY ./odoo /opt/odoo/odoo

# Asegurar line endings de Linux (evita errores de pip en archivos creados en Windows)
RUN sed -i 's/\r$//' requirements.txt setup.py

# Instalamos las dependencias (dentro de /opt/odoo)
RUN pip install --no-cache-dir -r requirements.txt
RUN pip install --no-cache-dir .

# Añadimos los addons locales
COPY ./addons /opt/odoo-custom-addons

# Crear usuario odoo
RUN useradd -m -d /var/lib/odoo -U -r -s /bin/bash odoo

# Crear directorios con permisos correctos (antes del VOLUME)
RUN mkdir -p /var/lib/odoo /opt/odoo-custom-addons /etc/odoo && \
    chown -R odoo:odoo /var/lib/odoo /opt/odoo-custom-addons

# Copiar configuración
COPY odoo.conf /etc/odoo/odoo.conf
RUN chown odoo:odoo /etc/odoo/odoo.conf

# Copiar entrypoint
COPY entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh

VOLUME ["/var/lib/odoo", "/opt/odoo-custom-addons"]

EXPOSE 8069 8072

ENTRYPOINT ["/entrypoint.sh"]
CMD ["odoo", "--config=/etc/odoo/odoo.conf"]
