# -*- coding: utf-8 -*-
from odoo import models, fields, api
import string
import random


class UbsMegaCoupon(models.Model):
    _name = 'ubs.mega.coupon'
    _description = 'Cupón de Descuento UBS MEGA POS'

    name = fields.Char('Código de Cupón', required=True, copy=False)
    active = fields.Boolean('Activo', default=True)
    discount_percentage = fields.Float('Descuento (%)', default=0.0)
    discount_fixed = fields.Float('Descuento Fijo (Monto)', default=0.0)
    partner_id = fields.Many2one('res.partner', string='Cliente Específico',
                                 help='Deje vacío para que sea global.')
    is_used = fields.Boolean('Utilizado', default=False, readonly=True)

    _sql_constraints = [
        ('name_uniq', 'unique (name)', 'El código del cupón debe ser único.'),
    ]

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if not vals.get('name'):
                chars = string.ascii_uppercase + string.digits
                vals['name'] = ''.join(random.choice(chars) for _ in range(8))
        return super().create(vals_list)
