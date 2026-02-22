# -*- coding: utf-8 -*-
from odoo import models, fields, api

class SaleOrder(models.Model):
    _inherit = 'sale.order'

    def action_confirm(self):
        """
        Interceptamos la confirmación de presupuestos/órdenes (ecommerce o manual)
        para sumar los puntos de lealtad al cliente.
        """
        res = super(SaleOrder, self).action_confirm()
        for order in self:
            # Otorgar puntos si el usuario existe (no es invitado puro sin partner)
            if order.partner_id and order.amount_total > 0:
                # Buscar la configuración del POS UBS activa para tomar la tasa
                pos_config = self.env['pos.config'].sudo().search([('ubs_interface_enabled', '=', True)], limit=1)
                if pos_config and pos_config.ubs_loyalty_points_per_currency > 0:
                    points_earned = order.amount_total * pos_config.ubs_loyalty_points_per_currency
                    order.partner_id.ubs_loyalty_points += points_earned
        return res
