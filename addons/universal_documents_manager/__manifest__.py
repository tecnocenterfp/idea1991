{
    'name': 'Universal Documents Manager',
    'version': '19.0.1.0.0',
    'category': 'Productivity/Documents',
    'summary': 'Document Expiry Tracking and Automated Notifications',
    'author': 'Antigravity',
    'depends': ['universal_core_engine', 'mail'],
    'data': [
        'security/ir.model.access.csv',
        'data/ir_cron_data.xml',
        'views/document_management_views.xml',
        'views/res_config_settings_views.xml',
    ],
    'installable': True,
    'application': True,
    'license': 'LGPL-3',
}
