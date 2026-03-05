# -*- coding: utf-8 -*-
from odoo import models, fields

class ResCompany(models.Model):
    _inherit = 'res.company'

    ubs_web_can_pickup = fields.Boolean('Permitir Retiro en Tienda (Web)', default=True)
    ubs_web_low_stock_threshold = fields.Float('Umbral de Stock Bajo (Web)', default=10.0)
    ubs_web_stock_label_available = fields.Char('Etiqueta "Disponible"', default='Disponible')
    ubs_web_stock_label_low = fields.Char('Etiqueta "Poca disponibilidad"', default='Poca disponibilidad')
    ubs_web_stock_label_empty = fields.Char('Etiqueta "Sin existencia"', default='Sin existencia')
