# -*- coding: utf-8 -*-
from odoo import models, fields

class ResPartner(models.Model):
    _inherit = 'res.partner'

    ubs_is_shipping_agency = fields.Boolean('Es Agencia de Envío', default=False)
