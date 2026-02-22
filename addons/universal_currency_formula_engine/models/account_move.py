from odoo import models, api

class AccountMove(models.Model):
    _inherit = 'account.move'

    @api.onchange('currency_id', 'invoice_date', 'date')
    def _onchange_currency_formula_trigger(self):
        for move in self:
            if move.currency_id and move.currency_id.x_formula_activa:
                move.currency_id.action_update_rate()
