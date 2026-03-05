import sys
import os
import odoo

# Initialize Odoo context
odoo.tools.config.parse_config(['-c', '/etc/odoo/odoo.conf', '-d', 'piston_demo'])
import odoo.modules.registry
registry = odoo.modules.registry.Registry('piston_demo')

with registry.cursor() as cr:
    env = odoo.api.Environment(cr, odoo.SUPERUSER_ID, {})
    session = env['pos.session'].search([('state', '!=', 'closed')], limit=1, order='id desc')
    print("SESSION:", session)
    if session:
        try:
            res = session.ubs_close_session_details(closing_cash=0.0)
            print("RES:", res)
        except Exception as e:
            import traceback
            print("ERROR:")
            traceback.print_exc()

