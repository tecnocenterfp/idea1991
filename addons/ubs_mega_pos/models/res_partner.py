# -*- coding: utf-8 -*-
from odoo import api, models, fields


class ResPartner(models.Model):
    _inherit = 'res.partner'

    ubs_loyalty_points = fields.Float(
        string='Puntos de Lealtad (UBS)',
        compute='_compute_ubs_loyalty_points',
        help='Puntos computados desde la billetera nativa de Lealtad de Odoo.',
    )

    ubs_total_debt = fields.Float(
        string='Deuda Total (Multi-Empresa)',
        compute='_compute_ubs_total_debt',
        help='Suma de saldos pendientes en todas las empresas del sistema.',
    )

    def _compute_ubs_loyalty_points(self):
        for partner in self:
            points = 0.0
            has_loyalty = self.env['ir.model'].sudo().search(
                [('model', '=', 'loyalty.program')]
            )
            if has_loyalty:
                program = self.env['loyalty.program'].sudo().search(
                    [('program_type', '=', 'loyalty')], limit=1
                )
                if program:
                    card = self.env['loyalty.card'].sudo().search(
                        [('partner_id', '=', partner.id), ('program_id', '=', program.id)],
                        limit=1,
                    )
                    if card:
                        points = card.points
            partner.ubs_loyalty_points = points

    def _compute_ubs_total_debt(self):
        for partner in self:
            # Buscamos el saldo (balance) del socio a través de todas las compañías.
            # Odoo por defecto filtra por compañía actual, usamos sudo() y un dominio amplio si es necesario,
            # pero 'credit' suele ser un campo computado que ya considera la compañía.
            # Para deuda multi-empresa real, consultamos account.move.line directamente.
            
            # Buscamos las líneas de asiento contable de tipo 'receivable' que no estén conciliadas
            # a través de todas las compañías permitidas.
            debt = 0.0
            move_lines = self.env['account.move.line'].sudo().search([
                ('partner_id', '=', partner.id),
                ('account_id.account_type', '=', 'asset_receivable'),
                ('parent_state', '=', 'posted'),
                ('reconciled', '=', False)
            ])
            # El saldo es debito - credito
            for line in move_lines:
                debt += (line.debit - line.credit)
            
            partner.ubs_total_debt = debt

    @api.model
    def ubs_get_debt_breakdown(self, partner_id=None):
        """Retorna el desglose de deuda por compañía para el socio."""
        partner = self.browse(partner_id) if partner_id else self
        if not partner.exists():
            return []
        
        move_lines = self.env['account.move.line'].sudo().search([
            ('partner_id', '=', partner.id),
            ('account_id.account_type', '=', 'asset_receivable'),
            ('parent_state', '=', 'posted'),
            ('reconciled', '=', False)
        ])
        
        breakdown = {}
        for line in move_lines:
            company_name = line.company_id.name
            if company_name not in breakdown:
                breakdown[company_name] = 0.0
            breakdown[company_name] += (line.debit - line.credit)
        
        # Filtrar solo las que tengan saldo significativo y formatear
        result = []
        for name, amount in breakdown.items():
            if abs(amount) > 0.01:
                result.append({
                    'company_name': name,
                    'amount': amount
                })
        
        return result
