# -*- coding: utf-8 -*-
{
    'name': 'UBS MEGA POS V2',
    'version': '19.0.2.0.9',
    'category': 'Point of Sale',
    'summary': 'V2 con Caché de Servidor, Triple Moneda y Desempeño Premium (OWL/Tailwind)',
    'description': """
UBS MEGA POS V2 — Arquitectura de Alto Rendimiento
===================================================
- Motor de Caché Híbrido (Server-side) para Precios y Stock
- Paridad 1:1 Forzada para productos Nacionales
- Interfaz Glassmorphism Heredada y Optimizada
- Sistema de Acceso Fast-Pass (Token + PIN)
- Notificaciones WhatsApp Automáticas al Cierre
- Stock Multi-empresa con Restricción Local
""",
    'author': 'UBS',
    'depends': [
        'point_of_sale',
        'web',
        'sale',
        'stock',
        'mail',
        'pos_hr',
        'universal_core_engine',
    ],
    'data': [
        'security/ir.model.access.csv',
        'data/ir_cron_data.xml',
        'views/pos_config_views_v2.xml',
        'views/pos_config_views.xml',
        'views/hr_employee_views.xml',
        'views/ubs_pos_cache_views.xml',
        'views/v2_templates.xml',
        'views/v2_fast_pass.xml',
        'views/ubs_pos_v2_user_views.xml',
    ],
    'assets': {
        'ubs_mega_pos_v2.spa': [
            'web/static/src/module_loader.js',
            'web/static/lib/owl/owl.js',
            'web/static/lib/owl/odoo_module.js',
            'ubs_mega_pos_v2/static/src/css/mega_pos.css',
            'ubs_mega_pos_v2/static/src/app/utils/rpc.js',
            'ubs_mega_pos_v2/static/src/app/utils/currency.js',
            'ubs_mega_pos_v2/static/src/app/pos_store.js',
            'ubs_mega_pos_v2/static/src/components/QrInstallModal.js',
            'ubs_mega_pos_v2/static/src/components/CashOpeningPopup.js',
            'ubs_mega_pos_v2/static/src/components/CustomerScreen.js',
            'ubs_mega_pos_v2/static/src/components/PaymentPanel.js',
            'ubs_mega_pos_v2/static/src/components/ProductGrid.js',
            'ubs_mega_pos_v2/static/src/components/Notification.js',
            'ubs_mega_pos_v2/static/src/components/PosInterface.js',
            'ubs_mega_pos_v2/static/src/app/main.js',
        ]
    },
    'installable': True,
    'application': True,
    'license': 'LGPL-3',
}
