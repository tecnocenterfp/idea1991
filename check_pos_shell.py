import os
output_path = '/opt/odoo-custom-addons/debug_output.txt'
with open(output_path, 'w') as f:
    f.write("--- DEBUG POS SESSIONS ---\n")
    sessions = env['pos.session'].search([('state', '=', 'opened')])
    if not sessions:
        f.write("No open sessions found.\n")
    for s in sessions:
        f.write(f"Session: {s.name} (ID: {s.id})\n")
        f.write(f"  Config: {s.config_id.name} (ID: {s.config_id.id})\n")
        f.write(f"  Default PL: {s.config_id.pricelist_id.name} (ID: {s.config_id.pricelist_id.id})\n")
        f.write(f"  Available PLs: {s.config_id.available_pricelist_ids.mapped('name')}\n")
    
    product = env['product.product'].search([('name', 'ilike', 'Pila de Gasolina')], limit=1)
    if product:
        f.write(f"\nProducto: {product.name} (ID: {product.id})\n")
        pl_nacional = env['product.pricelist'].search([('name', 'ilike', 'Nacional')], limit=1)
        if pl_nacional:
            price = pl_nacional._get_product_price(product, 1.0)
            f.write(f"  Precio Nacional 1.0: {price} ({pl_nacional.currency_id.name})\n")
        else:
            f.write("  Pricelist Nacional no encontrada.\n")
    
    f.write("\n--- FIN ---\n")
f.close()
print("Script finished, check /opt/odoo-custom-addons/debug_output.txt")
os.chmod(output_path, 0o666)
