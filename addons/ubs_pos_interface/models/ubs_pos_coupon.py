# -*- coding: utf-8 -*-
from odoo import models, fields, api
import string
import random

class UbsPosCoupon(models.Model):
    _name = 'ubs.pos.coupon'
    _description = 'Cupón de Descuento UBS POS'

    name = fields.Char('Código de Cupón', required=True, copy=False)
    active = fields.Boolean('Activo', default=True)
    discount_percentage = fields.Float('Porcentaje de Descuento (%)', default=0.0)
    discount_fixed = fields.Float('Descuento Fijo (Monto)', default=0.0)
    
    partner_id = fields.Many2one('res.partner', string='Cliente Específico',
                                 help='Seleccione un cliente si este cupón es exclusivo para él.')
    is_used = fields.Boolean('Fue Utilizado', default=False, readonly=True)
    
    _sql_constraints = [
        ('name_uniq', 'unique (name)', 'El código del cupón debe ser único.')
    ]

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if not vals.get('name'):
                # Generar un código aleatorio si no se provee
                chars = string.ascii_uppercase + string.digits
                vals['name'] = ''.join(random.choice(chars) for _ in range(8))
        return super(UbsPosCoupon, self).create(vals_list)
