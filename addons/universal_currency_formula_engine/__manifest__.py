{
    'name': 'Universal Currency Formula Engine',
    'version': '19.0.1.0.0',
    'category': 'Accounting/Currency',
    'summary': 'Non-Invasive Dynamic Currency Calculation Engine',
    'author': 'Antigravity',
    'depends': ['base', 'account', 'sale', 'universal_core_engine'],
    'data': [
        'security/ir.model.access.csv',
        'views/currency_formula_views.xml',
    ],
    'installable': True,
    'application': False,
    'license': 'LGPL-3',
}
