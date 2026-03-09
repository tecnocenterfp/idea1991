# -*- coding: utf-8 -*-
from odoo import models, fields, api

class PosPriceLog(models.Model):
    _name = 'ubs.mega.price.log'
    _description = 'Registro de Modificación de Precios UBS MEGA POS V2'
    _order = 'create_date desc'

    config_id = fields.Many2one('pos.config', string='Punto de Venta', required=True, readonly=True, ondelete='cascade')
    user_id = fields.Many2one('res.users', string='Cajero', required=True, readonly=True)
    product_id = fields.Many2one('product.product', string='Producto', required=True, readonly=True)
    old_price = fields.Float(string='Precio Anterior', required=True, readonly=True, digits='Product Price')
    new_price = fields.Float(string='Nuevo Precio', required=True, readonly=True, digits='Product Price')

    @api.model
    def log_price_change(self, config_id, user_id, product_id, old_price, new_price):
        return self.create({
            'config_id': config_id,
            'user_id': user_id,
            'product_id': product_id,
            'old_price': old_price,
            'new_price': new_price,
        }).id
