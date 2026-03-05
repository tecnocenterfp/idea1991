# -*- coding: utf-8 -*-
{
    'name': 'UBS Mega PWA',
    'version': '19.0.1.0.0',
    'category': 'Sales/Point of Sale',
    'summary': 'Módulo Nativo PWA (Progressive Web App) para Vendedores Móviles.',
    'description': """
UBS Mega PWA:
- Interfaz desacoplada y súper rápida (Vanilla/Tailwind).
- Login por PIN para vendedores.
- Precios y catálogos en Múltiples Monedas (Bs, $, €).
- Vista de inventario detallada por ubicación.
- Gestión de Deudas de clientes y Cuentas por Cobrar.
- Órdenes de preventa directas a MEGA POS.
    """,
    'author': 'UBS',
    'depends': [
        'base',
        'web',
        'sale',
        'point_of_sale',
        'ubs_mega_pos'
    ],
    'data': [
        'views/pwa_templates.xml',
    ],
    'assets': {},
    'installable': True,
    'application': True,
    'license': 'LGPL-3',
}
