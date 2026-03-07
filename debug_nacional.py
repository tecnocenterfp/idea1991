from odoo import api, SUPERUSER_ID, registry

def debug_1to1():
    rw = registry.Registry('piston_demo')
    with rw.cursor() as cr:
        env = api.Environment(cr, SUPERUSER_ID, {})
        config = env['pos.config'].search([('ubs_mega_enabled','=',True)], limit=1)
        product = env['product.product'].search([('barcode','=','PG0102')], limit=1)
        
        print(f"--- CONFIG ---")
        print(f"Name: {config.name}")
        print(f"Force 1:1: {getattr(config, 'ubs_pwa_force_nacional_1to1', 'MISSING')}")
        print(f"Pricelist: {config.pricelist_id.name}")
        
        print(f"--- PRODUCT ---")
        print(f"Name: {product.name}")
        print(f"Pricing Type: {getattr(product, 'ubs_pricing_type', 'MISSING')}")
        
        # Test the logic used in the controller
        is_nacional = getattr(product, 'ubs_pricing_type', '') == 'national' or 'nacional' in (config.pricelist_id.name or '').lower()
        print(f"Determined is_nacional: {is_nacional}")

if __name__ == '__main__':
    debug_1to1()
