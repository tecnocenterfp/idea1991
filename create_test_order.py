import sys
sys.path.append('/usr/lib/python3/dist-packages')
import odoo
odoo.tools.config.parse_config(['-c', '/etc/odoo/odoo.conf'])
registry = odoo.modules.registry.Registry('piston_demo')

with registry.cursor() as cr:
    env = odoo.api.Environment(cr, odoo.SUPERUSER_ID, {})
    
    # 1. Buscar o crear cliente "Cliente Prueba Portal Auto"
    partner = env['res.partner'].search([('name', '=', 'Cliente Prueba Portal Auto')], limit=1)
    if not partner:
        partner = env['res.partner'].create({'name': 'Cliente Prueba Portal Auto', 'phone': '04121234567'})
        
    # 2. Buscar un producto aleatorio disponible en POS
    product = env['product.product'].search([('available_in_pos', '=', True)], limit=1)
    if not product:
        raise Exception("No hay productos disponibles en el POS para crear el pedido de prueba.")

    # 3. Crear el Sale Order con origen "Portal UBS PWA"
    order = env['sale.order'].create({
        'partner_id': partner.id,
        'state': 'draft',
        'origin': 'Portal UBS PWA',
        'order_line': [(0, 0, {
            'product_id': product.id,
            'product_uom_qty': 2.0,
            'price_unit': product.lst_price,
        })]
    })
    env.cr.commit()
    print(f"Pedido de prueba creado exitosamente: {order.name} (ID: {order.id})")
