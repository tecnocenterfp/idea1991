# -*- coding: utf-8 -*-
from odoo import http
from odoo.http import request

class WebConsultaController(http.Controller):

    @http.route(['/ubs_web_consulta/update_delivery'], type='json', auth="public", website=True)
    def update_delivery_info(self, **post):
        order = request.website.sale_get_order()
        if not order:
            return {'status': 'error', 'message': 'No order found'}

        vals = {}
        if 'delivery_type' in post:
            vals['ubs_delivery_type'] = post['delivery_type']
        
        if 'pickup_store_id' in post:
            vals['ubs_pickup_store_id'] = int(post['pickup_store_id']) if post['pickup_store_id'] else False
            
        if 'shipping_agency_id' in post:
            vals['ubs_shipping_agency_id'] = int(post['shipping_agency_id']) if post['shipping_agency_id'] else False
            
        if 'shipping_address_custom' in post:
            vals['ubs_shipping_address_custom'] = post['shipping_address_custom']

        if vals:
            order.sudo().write(vals)
            
        return {'status': 'success'}
