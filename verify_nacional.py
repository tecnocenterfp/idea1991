import sys

config = env['pos.config'].search([], limit=1)
nacional_pl = env['product.pricelist'].search([('name', 'ilike', 'nacional')], limit=1)

if not nacional_pl:
    print("Nacional pricelist not found")
    sys.exit(0)

pos_session = env['pos.session'].search([('config_id', '=', config.id), ('state', '=', 'opened')], limit=1)
if not pos_session:
    pos_session = env['pos.session'].search([('config_id', '=', config.id)], limit=1)

products = env['product.product'].search([('name', 'in', ['Bote de basura con pedal', 'PILA DE GASOLINA HAMMER'])])

print(f"Testing with EXPLICIT pricelist: {nacional_pl.name}")

for p in products:
    info = pos_session.ubs_get_product_info(p.id, pricelist_id=nacional_pl.id)
    prices = info.get('prices_summary', {})
    base = prices.get('base', {}).get('price')
    sec = prices.get('sec', {}).get('price')
    third = prices.get('third', {}).get('price')
    print(f"{p.name}: Base={base}, Sec={sec}, Third={third}")
    if base == sec:
        print(" -> OK (1:1 Ratio)")
    else:
        print(" -> ERROR")
