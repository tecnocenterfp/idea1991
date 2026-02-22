{
    'name': 'Universal Workshop 360',
    'version': '19.0.1.0.0',
    'category': 'Services/Workshop',
    'summary': 'Repair Orders, Vehicle Management, and Diagnostics',
    'author': 'Antigravity',
    'depends': ['universal_core_engine', 'stock', 'account', 'mail'],
    'data': [
        'security/ir.model.access.csv',
        'views/workshop_vehicle_views.xml',
        'views/res_config_settings_views.xml',
        'views/workshop_order_views.xml',
        'views/workshop_mechanic_views.xml',
        'views/workshop_report_views.xml',
    ],
    'installable': True,
    'application': True,
    'license': 'LGPL-3',
}
