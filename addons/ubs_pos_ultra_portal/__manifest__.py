# -*- coding: utf-8 -*-
{
    'name': 'UBS POS Ultra Portal',
    'version': '19.0.1.0.3',
    'category': 'Sales/Point of Sale',
    'summary': 'PWA de preventa y consulta técnica multi-empresa integrada con POS',
    'description': """
Eco-sistema de preventa UBS:
- PWA Headless para movilidad de vendedores.
- Modo Offline con recuperación automática.
- Consulta de stock multi-empresa.
- Integración nativa con ubs_pos_interface.
    """,
    'author': 'UBS',
    'depends': [
        'base',
        'web',
        'mail',
        'product',
        'stock',
        'sale',
        'point_of_sale',
        'ubs_pos_interface',
        'universal_core_engine'
    ],
    'data': [
        'security/ubs_pos_ultra_portal_security.xml',
        'security/ubs_vendedor_security.xml',
        'security/ir.model.access.csv',
        'views/ubs_vendedor_views.xml',
        'views/res_config_settings_views.xml',
        'views/portal_templates.xml',
    ],
    'assets': {
        'ubs_pos_ultra_portal.portal_pwa': [
            'web/static/src/module_loader.js',
            'web/static/lib/owl/owl.js',
            'web/static/lib/owl/odoo_module.js',
            'ubs_pos_ultra_portal/static/src/portal/utils/**/*.js',
            'ubs_pos_ultra_portal/static/src/portal/components/**/*.js',
            'ubs_pos_ultra_portal/static/src/portal/app.js',
        ],
    },
    'installable': True,
    'application': True,
    'license': 'LGPL-3',
}
