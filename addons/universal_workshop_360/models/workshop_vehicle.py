from odoo import models, fields, api

class WorkshopVehicle(models.Model):
    _name = 'workshop.vehicle'
    _description = 'Vehículo de Taller'
    _inherit = ['mail.thread', 'mail.activity.mixin']

    name = fields.Char(string="Placa / Identificador", required=True, tracking=True)
    brand = fields.Char(string="Marca", required=True)
    model = fields.Char(string="Modelo", required=True)
    year = fields.Integer(string="Año")
    color = fields.Char(string="Color")
    
    partner_id = fields.Many2one('res.partner', string="Propietario", required=True, tracking=True)
    image_128 = fields.Image("Imagen", max_width=128, max_height=128)
    
    vin_sn = fields.Char(string="VIN / Nro. Chasis", tracking=True)
    engine_number = fields.Char(string="Nro. de Motor")
    last_mileage = fields.Integer(string="Último Kilometraje", tracking=True)
    
    order_ids = fields.One2many('workshop.order', 'vehicle_id', string="Historial de Órdenes")
    order_count = fields.Integer(string="Cant. de Órdenes", compute='_compute_order_stats')
    total_maintenance_cost = fields.Float(string="Costo Total Mantenimiento", compute='_compute_order_stats')
    
    notes = fields.Text(string="Notas Técnicas")

    @api.depends('order_ids', 'order_ids.amount_total', 'order_ids.state')
    def _compute_order_stats(self):
        for rec in self:
            rec.order_count = len(rec.order_ids)
            rec.total_maintenance_cost = sum(rec.order_ids.filtered(lambda o: o.state == 'done').mapped('amount_total'))

    def action_view_orders(self):
        self.ensure_one()
        return {
            'name': 'Órdenes de Trabajo',
            'type': 'ir.actions.act_window',
            'res_model': 'workshop.order',
            'view_mode': 'list,form',
            'domain': [('vehicle_id', '=', self.id)],
            'context': {'default_vehicle_id': self.id, 'default_partner_id': self.partner_id.id},
        }

    def name_get(self):
        result = []
        for rec in self:
            name = f"{rec.brand} {rec.model} ({rec.name})"
            result.append((rec.id, name))
        return result
