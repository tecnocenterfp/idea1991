{
    'name': 'Universal Core Engine',
    'version': '19.0.1.0.1',
    'category': 'Hidden',
    'summary': 'Core engine for Universal Business Suite 2.0',
    'author': 'Antigravity',
    'depends': ['base', 'web', 'mail'],
    'data': [
        'data/data.xml',
        'data/report_paperformat_data.xml',
        'views/res_config_settings_views.xml',
        'views/res_partner_views.xml',
    ],
    'assets': {
        'web.assets_backend': [
            'universal_core_engine/static/src/css/universal_ui.css',
        ],
    },
    'installable': True,
    'application': False,
    'license': 'LGPL-3',
}
