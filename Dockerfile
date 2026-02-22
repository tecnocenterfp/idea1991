# Dockerfile - Odoo desde fuente local
FROM python:3.12-slim-bookworm

ENV DEBIAN_FRONTEND=noninteractive
ENV LANG=C.UTF-8

# Instalar dependencias del sistema
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    libldap2-dev \
    libsasl2-dev \
    libssl-dev \
    libjpeg-dev \
    libffi-dev \
    libxml2-dev \
    libxslt1-dev \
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
    && rm -rf /var/lib/apt/lists/*

# Actualizar pip, setuptools y wheel
RUN pip install --upgrade pip setuptools wheel

# --- Optimización: Descarga de Odoo Core ---
# Clonamos solo la rama 19.0 y con depth 1 para ahorrar espacio
RUN git clone --depth 1 --branch 19.0 https://github.com/odoo/odoo.git /opt/odoo

# Copiamos archivos de dependencias al directorio de trabajo
WORKDIR /opt/odoo
COPY ./requirements.txt /opt/odoo/requirements.txt
COPY ./setup.py /opt/odoo/setup.py

# Instalamos las dependencias (dentro de /opt/odoo)
RUN pip install --no-cache-dir -r requirements.txt
RUN pip install --no-cache-dir -e .

# Añadimos los addons locales
COPY ./addons /mnt/extra-addons

# Crear usuario odoo
RUN useradd -m -d /var/lib/odoo -U -r -s /bin/bash odoo

# Crear directorios con permisos correctos (antes del VOLUME)
RUN mkdir -p /var/lib/odoo /mnt/extra-addons /etc/odoo && \
    chown -R odoo:odoo /var/lib/odoo /mnt/extra-addons

# Copiar configuración
COPY odoo.conf /etc/odoo/odoo.conf
RUN chown odoo:odoo /etc/odoo/odoo.conf

# Copiar entrypoint
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

VOLUME ["/var/lib/odoo", "/mnt/extra-addons"]

EXPOSE 8069 8072

ENTRYPOINT ["/entrypoint.sh"]
CMD ["odoo", "--config=/etc/odoo/odoo.conf"]
