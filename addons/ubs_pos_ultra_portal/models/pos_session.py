# -*- coding: utf-8 -*-
from odoo import models, api

class PosSession(models.Model):
    _inherit = 'pos.session'

    def ubs_get_portal_orders(self, params=None):
        """
        Devuelve pedidos borrador creados por el portal para ser procesados en el POS.
        Accesible vía generic RPC puente del POS.
        """
        import logging
        _logger = logging.getLogger(__name__)

        # Fetch orders specifically for the POS Session's company
        company_id = self.company_id.id
        
        # 1. Primary search with loose origin
        orders = self.env['sale.order'].sudo().with_context(allowed_company_ids=[company_id], active_test=False).search([
            ('origin', 'ilike', 'Portal%'),
            ('state', 'in', ['draft', 'sent']),
            ('company_id', '=', company_id)
        ], order='create_date desc', limit=40)

        _logger.info('UBS POS: Found %s portal orders searching for "Portal%%" for company %s', len(orders), company_id)
        
        # 2. If nothing found, log ALL draft sale orders count for total visibility for this company
        if not orders:
            all_drafts = self.env['sale.order'].sudo().with_context(allowed_company_ids=[company_id]).search([('state', '=', 'draft'), ('company_id', '=', company_id)])
            origins = list(set(o.origin for o in all_drafts if o.origin))
            _logger.warning('UBS POS: No portal orders found for company %s. Total draft orders: %s. Distinct origins: %s', company_id, len(all_drafts), origins)

        result = []
        for o in orders:
            result.append({
                'id': o.id,
                'name': o.name,
                'partner_name': o.partner_id.name,
                'date': o.create_date,
                'amount_total': o.amount_total,
                'lines': [{
                    'product_id': l.product_id.id,
                    'qty': l.product_uom_qty,
                    'price_unit': l.price_unit,
                } for l in o.order_line]
            })
        return {'success': True, 'orders': result}

    def ubs_delete_portal_order(self, params=None):
        """
        Elimina un pedido del portal (sale.order) o lo marca como cancelado
        para que ya no aparezca como pendiente.
        """
        order_id = params.get('order_id') if params else None
        if not order_id:
            return {'error': 'ID de pedido no proporcionado.'}
        order = self.env['sale.order'].sudo().browse(order_id)
        if order.exists() and order.state == 'draft' and order.origin == 'Portal UBS PWA':
            # Option A: Delete completely
            order.unlink()
            
            # Option B: Or cancel it
            # order.write({'state': 'cancel'})
            return {'success': True}
        return {'error': 'No se pudo eliminar el pedido. Verifique que exista y siga en borrador.'}

    # Alias for backward compatibility with older cached frontends that might double-prefix
    def ubs_ubs_get_portal_orders(self, params=None):
        return self.ubs_get_portal_orders(params)

    def ubs_ubs_delete_portal_order(self, params=None):
        return self.ubs_delete_portal_order(params)
