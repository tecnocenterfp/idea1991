import os
output_path = '/opt/odoo-custom-addons/debug_prices_v2.txt'
with open(output_path, 'w') as f:
    f.write("--- DEBUG PRODUCT PRICES ---\n")
    product = env['product.product'].search([('name', 'ilike', 'Pila de Gasolina')], limit=1)
    if product:
        f.write(f"Producto: {product.name} (ID: {product.id})\n")
        f.write(f"  List Price (lst_price): {product.lst_price}\n")
        f.write(f"  Standard Price: {product.standard_price}\n")
        
        for pl in env['product.pricelist'].search([]):
            price_1 = pl._get_product_price(product, 1.0)
            price_6 = pl._get_product_price(product, 6.0)
            f.write(f"Pricelist: {pl.name} (ID: {pl.id})\n")
            f.write(f"  Price 1.0: {price_1}\n")
            f.write(f"  Price 6.0: {price_6}\n")
            
            # Investigar reglas
            items = env['product.pricelist.item'].search([('pricelist_id', '=', pl.id)])
            for item in items:
                # Filtrar si aplica al producto
                match = False
                if item.applied_on == '3_global': match = True
                elif item.applied_on == '1_product' and item.product_tmpl_id.id == product.product_tmpl_id.id: match = True
                elif item.applied_on == '0_product_variant' and item.product_id.id == product.id: match = True
                
                if match:
                    f.write(f"    Regla Match: {item.applied_on}, Min Qty: {item.min_quantity}, Compute: {item.compute_price}\n")
    else:
        f.write("Producto no encontrado\n")
    f.write("--- FIN ---\n")
os.chmod(output_path, 0o666)
