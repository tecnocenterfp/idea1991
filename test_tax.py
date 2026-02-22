import sys
from odoo import registry, SUPERUSER_ID, api
import odoo.tools.config as config
config.parse_config(['-c', '/etc/odoo/odoo.conf'])
reg = registry('equipopiston')
with reg.cursor() as cr:
    env = api.Environment(cr, SUPERUSER_ID, {})
    prod = env['product.product'].browse(70)
    print(f"Product: {prod.name}, Ist Price: {prod.lst_price}")
    for tax in prod.taxes_id:
        print(f"Tax: {tax.name}, Amount: {tax.amount}, Include: {tax.price_include}, Type: {tax.amount_type}")
