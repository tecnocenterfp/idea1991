import sys

config = env['pos.config'].search([], limit=1)
product = env['product.product'].search([('name', '=', 'Gabinete con puertas')], limit=1)
if not product:
    print("Product not found")
    sys.exit()

pos_session = env['pos.session'].search([('config_id', '=', config.id), ('state', '=', 'opened')], limit=1)
if not pos_session:
    pos_session = env['pos.session'].search([('config_id', '=', config.id)], limit=1)

print("\nTesting ubs_get_product_info IMPLICIT (no pricelist_id passed):")
info_1 = pos_session.ubs_get_product_info(product.id, qty=1.0)
info_11 = pos_session.ubs_get_product_info(product.id, qty=11.0)

print(f"Session info qty 1: {info_1['prices_summary']['base']['price']}")
print(f"Session info qty 11: {info_11['prices_summary']['base']['price']}")
