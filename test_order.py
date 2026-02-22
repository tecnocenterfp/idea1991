import sys
import json
import time
import odoo
odoo.tools.config.parse_config(['-c', '/etc/odoo/odoo.conf'])
registry = odoo.registry('equipopiston')
with registry.cursor() as cr:
    env = odoo.api.Environment(cr, odoo.SUPERUSER_ID, {})
    sess = env['pos.session'].search([('state','=','opened')], limit=1)
    if not sess:
        print("No open session")
        sys.exit(0)
    
    pm = sess.payment_method_ids[0]
    prod = env['product.product'].search([('available_in_pos','=',True)], limit=1)
    if not prod:
        print("No product")
        sys.exit(0)

    total = prod.lst_price
    print(f"Product: {prod.name}, taxes: {prod.taxes_id}, total: {total}")
    
    order_data = {
        'name': 'Test Order',
        'pos_reference': 'Test Order',
        'uuid': f'test-{time.time()}',
        'session_id': sess.id,
        'company_id': sess.config_id.company_id.id,
        'partner_id': False,
        'user_id': env.user.id,
        'amount_paid': total,
        'amount_total': total,
        'amount_tax': 0,
        'amount_return': 0,
        'lines': [
            [0, 0, {
                'product_id': prod.id,
                'qty': 1,
                'price_unit': total,
                'discount': 0,
                'tax_ids': [[6, 0, prod.taxes_id.ids]],
                'price_subtotal': total,
                'price_subtotal_incl': total,
                'name': 'Line 1'
            }]
        ],
        'payment_ids': [
            [0, 0, {
                'payment_method_id': pm.id,
                'amount': total,
                'is_change': False,
            }]
        ]
    }
    try:
        res = env['pos.order'].sync_from_ui([order_data])
        print("SUCCESS:", res)
    except Exception as e:
        print("ERROR:", e)
