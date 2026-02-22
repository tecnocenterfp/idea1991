from odoo import models, api

class SaleOrder(models.Model):
    _inherit = 'sale.order'

    @api.onchange('currency_id', 'date_order')
    def _onchange_currency_formula_trigger(self):
        for order in self:
            if order.currency_id and order.currency_id.x_formula_activa:
                order.currency_id.action_update_rate()
