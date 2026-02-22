from odoo import models, fields

class WorkshopMechanic(models.Model):
    _name = 'workshop.mechanic'
    _description = 'Mecánico de Taller'
    _inherit = ['mail.thread', 'mail.activity.mixin']

    name = fields.Char(string='Nombre Completo', required=True, tracking=True)
    partner_id = fields.Many2one('res.partner', string='Empleado Relacionado', tracking=True)
    user_id = fields.Many2one('res.users', string='Usuario de Sistema', copy=False, help="Usuario asociado para filtros y permisos")
    color = fields.Integer(string='Color')
    active = fields.Boolean(default=True)
    specialty = fields.Selection([
        ('general', 'Mecánica General'),
        ('electric', 'Electricidad'),
        ('bodywork', 'Carrocería'),
        ('tire', 'Cauchos/Llantas'),
        ('oil', 'Cambio de Aceite')
    ], string="Especialidad", default='general')
    
    _sql_constraints = [
        ('name_uniq', 'unique (name)', 'El nombre del mecánico debe ser único.')
    ]
