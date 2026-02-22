from odoo import models, fields, api

class WorkshopOrderLine(models.Model):
    _name = 'workshop.order.line'
    _description = 'Línea de Orden de Trabajo'

    order_id = fields.Many2one('workshop.order', string="Orden", ondelete='cascade', required=True)
    product_id = fields.Many2one('product.product', string="Producto/Servicio", domain="['|', ('type', '=', 'consu'), ('type', '=', 'service')]")
    name = fields.Char(string="Descripción", required=True)
    qty = fields.Float(string="Cantidad", default=1.0)
    price_unit = fields.Float(string="Precio Unitario")
    price_subtotal = fields.Float(string="Subtotal", compute='_compute_amount', store=True)

    @api.depends('qty', 'price_unit')
    def _compute_amount(self):
        for line in self:
            line.price_subtotal = line.qty * line.price_unit

    @api.onchange('product_id')
    def _onchange_product_id(self):
        if self.product_id:
            self.name = self.product_id.get_product_multiline_description_sale()
            self.price_unit = self.product_id.lst_price
