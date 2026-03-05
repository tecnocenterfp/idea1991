# -*- coding: utf-8 -*-
from odoo import models, fields

class SaleOrder(models.Model):
    _inherit = 'sale.order'

    ubs_delivery_type = fields.Selection([
        ('pickup', 'Retiro en Tienda'),
        ('shipping', 'Envío por Agencia')
    ], string='Tipo de Entrega', default='pickup')

    ubs_pickup_store_id = fields.Many2one('res.company', string='Tienda de Retiro')
    ubs_shipping_agency_id = fields.Many2one('res.partner', string='Agencia de Envío', domain=[('ubs_is_shipping_agency', '=', True)])
    ubs_shipping_address_custom = fields.Text('Dirección de Envío (Manual)')

    def get_ubs_available_pickup_companies(self):
        """ Retorna las compañías que tienen stock LIBRE REAL para todos los productos de la orden """
        self.ensure_one()
        all_pickup_companies = self.env['res.company'].sudo().search([('ubs_web_can_pickup', '=', True)])
        available_companies = self.env['res.company']
        
        for company in all_pickup_companies:
            # Buscar el almacén de esta compañía
            warehouse = self.env['stock.warehouse'].sudo().search([('company_id', '=', company.id)], limit=1)
            if not warehouse or not warehouse.lot_stock_id:
                continue

            has_stock = True
            for line in self.order_line:
                if not line.product_id or line.product_id.type == 'service':
                    continue
                
                # BÚSQUEDA DIRECTA EN QUANTS PARA EVITAR ERRORES MULTI-COMPAÑÍA DE ODOO
                # Sumamos la cantidad física menos la reservada en la ubicación de la sucursal
                domain = [
                    ('product_id', '=', line.product_id.id),
                    ('location_id', 'child_of', warehouse.lot_stock_id.id)
                ]
                quants = self.env['stock.quant'].sudo().search(domain)
                
                # Calculamos stock libre real
                available_qty = sum(quants.mapped('quantity')) - sum(quants.mapped('reserved_quantity'))
                
                print(f"UBS_STOCK_DEBUG_v3: Store: {company.name} | Product: {line.product_id.name} | LocID: {warehouse.lot_stock_id.id} | Needed: {line.product_uom_qty} | Found: {available_qty}")
                
                if available_qty < line.product_uom_qty:
                    has_stock = False
                    break
            
            if has_stock:
                available_companies |= company
        
        return available_companies
