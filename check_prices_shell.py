import sys
with open('/tmp/price_check_output.txt', 'w') as f:
    f.write("--- INICIO DE PRUEBA ---\n")
    product = env['product.product'].search([('name', 'ilike', 'Pila de Gasolina')], limit=1)
    if product:
        f.write(f"Producto: {product.name} (ID: {product.id})\n")
        for pl in env['product.pricelist'].search([]):
            f.write(f"Pricelist: {pl.name} (ID: {pl.id})\n")
            f.write(f"  Price 1.0: {pl._get_product_price(product, 1.0)}\n")
            f.write(f"  Price 6.0: {pl._get_product_price(product, 6.0)}\n")
            f.write(f"  Currency: {pl.currency_id.name}\n")
    else:
        f.write("Producto no encontrado\n")
    f.write("--- FIN DE PRUEBA ---\n")
