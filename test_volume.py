import sys
config = env['pos.config'].search([], limit=1)
product = env['product.product'].search([('name', '=', 'Gabinete con puertas')], limit=1)
if not product:
    print("Product not found")
    sys.exit()

nacional_pl = env['product.pricelist'].search([('name', 'ilike', 'nacional')], limit=1)

print(f"Testing {product.name} on {nacional_pl.name}")

price_1 = nacional_pl._get_product_price(product, 1.0)
price_11 = nacional_pl._get_product_price(product, 11.0)

print(f"Price for qty 1: {price_1}")
print(f"Price for qty 11: {price_11}")

pos_session = env['pos.session'].search([('config_id', '=', config.id), ('state', '=', 'opened')], limit=1)
if not pos_session:
    pos_session = env['pos.session'].search([('config_id', '=', config.id)], limit=1)

print("\nTesting ubs_get_product_info:")
info_1 = pos_session.ubs_get_product_info(product.id, pricelist_id=nacional_pl.id, qty=1.0)
info_11 = pos_session.ubs_get_product_info(product.id, pricelist_id=nacional_pl.id, qty=11.0)

try:
    print(f"Session info qty 1: {info_1['prices_summary']['base']['price']}")
    print(f"Session info qty 11: {info_11['prices_summary']['base']['price']}")
except Exception as e:
    print(e)
