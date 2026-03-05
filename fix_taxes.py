import sys
import os
import odoo
from odoo.tools.config import config

config.parse_config(['-c', '/etc/odoo/odoo.conf', '-d', 'piston_demo'])
import odoo.modules.registry
registry = odoo.modules.registry.Registry('piston_demo')

with registry.cursor() as cr:
    env = odoo.api.Environment(cr, odoo.SUPERUSER_ID, {})
    
    # Arreglar impuestos
    taxes = env['account.tax'].search([])
    print(f"Fixing {len(taxes)} taxes")
    for tax in taxes:
        tax.sudo().company_id = 1
        
    # Arreglar cuentas
    accounts = env['account.account'].search([])
    print(f"Fixing {len(accounts)} accounts")
    for acc in accounts:
        if 1 not in acc.company_ids.ids:
            try:
                acc.sudo().company_ids = [(4, 1)]
            except Exception as e:
                pass
                
    # Arreglar líneas de repartición de impuestos
    reparts = env['account.tax.repartition.line'].search([])
    print(f"Fixing {len(reparts)} repartition lines")
    for rep in reparts:
        try:
            rep.sudo().company_id = 1
        except Exception as e:
            pass

    print("Success")
