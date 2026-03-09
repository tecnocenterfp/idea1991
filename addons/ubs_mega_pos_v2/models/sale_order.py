# -*- coding: utf-8 -*-
from odoo import models, api

class SaleOrder(models.Model):
    _inherit = 'sale.order'

    @api.model
    def _prepare_invoice(self):
        res = super()._prepare_invoice()
        if res.get('narration') and self.origin and 'Portal' in self.origin:
            res['narration'] = ''
        return res
