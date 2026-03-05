# -*- coding: utf-8 -*-
from odoo import models, fields, api, _
from odoo.exceptions import ValidationError


class UbsVendedor(models.Model):
    _name = 'ubs.mega.vendedor'
    _description = 'Vendedor del Portal UBS MEGA POS'
    _inherit = ['mail.thread', 'mail.activity.mixin']

    name = fields.Char(related='user_id.name', store=True, readonly=False)
    user_id = fields.Many2one('res.users', string='Usuario Odoo', required=True, ondelete='cascade')
    image_1920 = fields.Image(string='Foto', related='user_id.image_1920', readonly=False)
    x_unique_code = fields.Char(
        string='Código de Acceso (6 dígitos)',
        required=True,
        copy=False,
        help='Código numérico de 6 dígitos para login rápido en el portal.',
    )
    company_id = fields.Many2one('res.company', string='Empresa', required=True, default=lambda self: self.env.company)
    active = fields.Boolean(default=True)

    _sql_constraints = [
        ('unique_code', 'unique(x_unique_code)', 'El código de acceso debe ser único.'),
    ]

    @api.constrains('x_unique_code')
    def _check_code_format(self):
        for record in self:
            if not record.x_unique_code.isdigit() or len(record.x_unique_code) != 6:
                raise ValidationError(_('El código de acceso debe tener exactamente 6 dígitos numéricos.'))


class ResUsers(models.Model):
    _inherit = 'res.users'

    ubs_mega_vendedor_ids = fields.One2many('ubs.mega.vendedor', 'user_id', string='Vendedores UBS MEGA')
