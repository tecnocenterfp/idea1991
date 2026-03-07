import sys

company = env.company
config = env['pos.config'].search([], limit=1)
product = env['product.product'].search([('name', '=', 'PILA DE GASOLINA HAMMER')], limit=1)
if not product:
    print("Product not found")
    sys.exit(1)

print(f"Product: {product.name}")

nacional_pls = env['product.pricelist'].sudo().search([('name', 'ilike', 'nacional'), ('company_id', 'in', [company.id, False])])
print(f"Nacional Pls: {nacional_pls.mapped('name')}")

n_rules = env['product.pricelist.item'].sudo().search([
    ('pricelist_id', 'in', nacional_pls.ids),
    '|',
    ('product_id', '=', product.id),
    ('product_tmpl_id', '=', product.product_tmpl_id.id)
], limit=1)

print(f"Is Nacional Product based on Rules? : {bool(n_rules)}")

