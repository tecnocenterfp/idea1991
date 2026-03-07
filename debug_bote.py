import sys
import logging

# Ensure debug logging is to console
logger = logging.getLogger('odoo.addons.ubs_mega_pos.models.pos_session')
logger.setLevel(logging.DEBUG)
handler = logging.StreamHandler(sys.stdout)
handler.setLevel(logging.DEBUG)
logger.addHandler(handler)

config = env['pos.config'].search([], limit=1)
pos_session = env['pos.session'].search([('config_id', '=', config.id), ('state', '=', 'opened')], limit=1)
if not pos_session:
    pos_session = env['pos.session'].search([('config_id', '=', config.id)], limit=1)

product = env['product.product'].search([('name', '=', 'Bote de basura con pedal')], limit=1)

if not product:
    print("Product not found")
    sys.exit(0)

print(f"Testing {product.name} (ID: {product.id})")
info = pos_session.ubs_get_product_info(product.id)
print("\n--- FINAL INFO ---")
print(info.get('prices_summary'))
