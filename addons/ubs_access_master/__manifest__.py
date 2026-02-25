# -*- coding: utf-8 -*-
{
    'name': 'UBS Access Master',
    'version': '19.0.1.0.0',
    'category': 'Technical/Security',
    'summary': 'Simplificación visual de la gestión de usuarios y seguridad para UBS',
    'author': 'UBS',
    'depends': ['base', 'sale', 'point_of_sale', 'ubs_pos_ultra_portal'],
    'data': [
        'security/ir.model.access.csv',
        'views/ubs_access_master_views.xml',
    ],
    'installable': True,
    'application': False,
    'license': 'LGPL-3',
}
