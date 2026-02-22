# -*- coding: utf-8 -*-
from odoo import models, fields

class PosPaymentMethod(models.Model):
    _inherit = 'pos.payment.method'

    ubs_require_reference = fields.Boolean(
        string='Requerir Referencia',
        default=False,
        help='Si está activo, el cajero deberá ingresar un número de referencia para este método de pago en el POS.'
    )

class PosPayment(models.Model):
    _inherit = 'pos.payment'

    ubs_reference = fields.Char(string='Referencia de Pago', help='Referencia ingresada desde el POS')
