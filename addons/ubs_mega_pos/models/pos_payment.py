# -*- coding: utf-8 -*-
from odoo import models, fields, api


class PosPaymentMethod(models.Model):
    _inherit = 'pos.payment.method'

    ubs_require_reference = fields.Boolean(
        string='Requerir Número de Referencia',
        default=False,
        help='Si está activo, el cajero debe ingresar una referencia bancaria para este método.',
    )
    ubs_is_credit = fields.Boolean(
        string='Es Venta a Crédito (Cuentas por Cobrar)',
        default=False,
        help='Odoo registrará esto directamente en Cuentas por Cobrar. Desvincula el diario automáticamente.',
    )
    ubs_is_courtesy = fields.Boolean(
        string='Es Pago de Cortesía',
        default=False,
        help='Si está marcado, requerirá la Clave de Cortesía configurada antes de aceptar el pago en el POS.',
    )

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if vals.get('ubs_is_credit'):
                vals['journal_id'] = False
                vals['split_transactions'] = True
        return super().create(vals_list)

    def write(self, vals):
        if vals.get('ubs_is_credit'):
            vals['journal_id'] = False
            vals['split_transactions'] = True
        return super().write(vals)

    @api.onchange('ubs_is_credit')
    def _onchange_ubs_is_credit(self):
        if self.ubs_is_credit:
            self.split_transactions = True
            self.journal_id = False

    @api.depends('ubs_is_credit')
    def _compute_type(self):
        super()._compute_type()
        for pm in self:
            if pm.ubs_is_credit:
                pm.type = 'pay_later'


class PosPayment(models.Model):
    _inherit = 'pos.payment'

    ubs_reference = fields.Char(
        string='Referencia de Pago',
        help='Referencia ingresada desde UBS MEGA POS (número de transferencia, cheque, etc.)',
    )
