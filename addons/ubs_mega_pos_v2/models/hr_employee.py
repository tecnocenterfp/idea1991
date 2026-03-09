# -*- coding: utf-8 -*-
from odoo import models, fields, api

class HrEmployee(models.Model):
    _inherit = 'hr.employee'

    ubs_pos_pin = fields.Char(string='PIN POS (6 dígitos)', help='Código de 6 dígitos para acceso Fast-Pass', copy=False)
    ubs_pos_role = fields.Selection([
        ('seller', 'Vendedor'),
        ('cashier', 'Cajero')
    ], string='Rol en POS V2', default='seller')
    ubs_pos_fast_pass_token = fields.Char(string='Token Acceso Rápido', copy=False)
