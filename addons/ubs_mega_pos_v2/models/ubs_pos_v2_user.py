from odoo import models, fields, api, _
import uuid
import hashlib

class UbsPosV2User(models.Model):
    _name = 'ubs.pos.v2.user'
    _description = 'Usuario del POS V2'

    name = fields.Char(string='Nombre Completo', required=True)
    pin = fields.Char(string='PIN de Acceso', required=True, help="PIN de 6 dígitos")
    role = fields.Selection([
        ('cajero', 'Cajero (Acceso Total)'),
        ('vendedor', 'Vendedor (Solo Preventa)')
    ], string='Rol', default='vendedor', required=True)
    
    company_id = fields.Many2one('res.company', string='Sucursal Asignada', default=lambda self: self.env.company)
    user_id = fields.Many2one('res.users', string='Usuario de Odoo Relacionado', help="Usuario para auditoría y permisos de backend")
    
    access_token = fields.Char(string='Token de Acceso', copy=False)
    
    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if not vals.get('access_token'):
                vals['access_token'] = str(uuid.uuid4())
            if vals.get('pin'):
                vals['pin'] = self._hash_pin(vals['pin'])
        return super(UbsPosV2User, self).create(vals_list)

    def write(self, vals):
        if vals.get('pin'):
            vals['pin'] = self._hash_pin(vals['pin'])
        return super(UbsPosV2User, self).write(vals)

    def _hash_pin(self, pin):
        if not pin:
            return pin
        return hashlib.sha256(pin.encode()).hexdigest()

    def action_generate_new_token(self):
        for record in self:
            record.access_token = str(uuid.uuid4())

    _sql_constraints = [
        ('pin_unique', 'unique(pin)', '¡El PIN de acceso debe ser único!')
    ]
