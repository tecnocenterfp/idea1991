from odoo import models, fields, api

class WorkshopOrder(models.Model):
    _name = 'workshop.order'
    _description = 'Orden de Reparación'
    _inherit = ['mail.thread', 'mail.activity.mixin']

    name = fields.Char(string="Referencia", required=True, copy=False, readonly=True, default='Nuevo')
    date = fields.Date(string="Fecha de Entrada", default=fields.Date.context_today, required=True)
    
    partner_id = fields.Many2one('res.partner', string="Cliente", required=True)
    vehicle_id = fields.Many2one('workshop.vehicle', string="Vehículo", domain="[('partner_id', '=', partner_id)]", required=True)
    
    state = fields.Selection([
        ('draft', 'Borrador'),
        ('diagnosing', 'Diagnóstico'),
        ('waiting_parts', 'Esperando Repuestos'),
        ('in_progress', 'En Reparación'),
        ('done', 'Listo'),
        ('cancel', 'Cancelado')
    ], string="Estado", default='draft', tracking=True)

    notes = fields.Text(string="Notas Técnicas")
    diagnosis = fields.Text(string="Diagnóstico Inicial")
    resolution = fields.Text(string="Resolución / Trabajo Realizado")
    
    line_ids = fields.One2many('workshop.order.line', 'order_id', string="Líneas de Trabajo")
    amount_total = fields.Float(string="Total", compute='_compute_amount_total', store=True)

    @api.depends('line_ids.price_subtotal')
    def _compute_amount_total(self):
        for order in self:
            order.amount_total = sum(order.line_ids.mapped('price_subtotal'))

    mechanic_id = fields.Many2one('workshop.mechanic', string="Mecánico Asignado", tracking=True)
    mechanic_user_id = fields.Many2one(related='mechanic_id.user_id', string="Usuario del Mecánico", store=True)
    date_start = fields.Datetime(string="Inicio Trabaj", tracking=True)
    date_finish = fields.Datetime(string="Fin Trabajo", tracking=True)

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if vals.get('name', 'Nuevo') == 'Nuevo':
                vals['name'] = self.env['ir.sequence'].next_by_code('workshop.order') or '0000'
        return super().create(vals_list)

    def action_start_diagnosis(self):
        self.write({'state': 'diagnosing'})

    def action_wait_parts(self):
        self.write({'state': 'waiting_parts'})

    def action_repair(self):
        self.write({'state': 'in_progress'})

    def action_done(self):
        self.write({'state': 'done'})
