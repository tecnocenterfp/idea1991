# -*- coding: utf-8 -*-
from odoo import models, fields

class ResPartner(models.Model):
    _inherit = 'res.partner'

    ubs_loyalty_points = fields.Float(
        string='Puntos de Lealtad (UBS)',
        compute='_compute_ubs_loyalty_points',
        help='Puntos computados desde la billetera nativa de Lealtad de Odoo.',
    )

    def _compute_ubs_loyalty_points(self):
        for partner in self:
            points = 0.0
            has_loyalty = self.env['ir.model'].sudo().search([('model', '=', 'loyalty.program')])
            if has_loyalty:
                program = self.env['loyalty.program'].sudo().search([('program_type', '=', 'loyalty')], limit=1)
                if program:
                    card = self.env['loyalty.card'].sudo().search([
                        ('partner_id', '=', partner.id),
                        ('program_id', '=', program.id)
                    ], limit=1)
                    if card:
                        points = card.points
            partner.ubs_loyalty_points = points
