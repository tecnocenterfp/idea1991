# -*- coding: utf-8 -*-
{
    'name': 'Web Consulta - Retiros y Envíos',
    'version': '19.0.1.0.0',
    'category': 'Website/Website',
    'summary': 'Gestión de retiros en tienda, envíos por agencia y stock semántico para eCommerce.',
    'description': """
Módulo Web Consulta:
====================
- Selección de sucursal para retiro en tienda durante el checkout.
- Selección de agencia de envío y dirección manual.
- Visualización de stock semántico (Disponible, Poca disponibilidad, Sin existencia).
- Configuración de umbrales de stock por empresa.
    """,
    'author': 'UBS',
    'depends': [
        'website_sale',
        'stock',
        'sale',
        'website_sale_stock',
        'website_sale_collect',
    ],
    'data': [
        'security/ir.model.access.csv',
        'views/res_company_views.xml',
        'views/sale_order_views.xml',
        'views/res_partner_views.xml',
        'views/product_views.xml',
        'views/low_stock_report_views.xml',
        'views/website_sale_templates.xml',
    ],
    'installable': True,
    'application': True,
    'license': 'LGPL-3',
}
