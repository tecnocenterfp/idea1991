from odoo import models, fields, api, _
from odoo.exceptions import UserError

class AccountPaymentNotification(models.Model):
    _name = 'account.payment.notification'
    _description = 'Notificación de Pago de Vendedor'
    _order = 'create_date desc'

    name = fields.Char(string='Referencia', required=True, copy=False, readonly=True, default=lambda self: _('Nuevo'))
    partner_id = fields.Many2one('res.partner', string='Cliente', required=True)
    amount = fields.Float(string='Monto', required=True)
    currency_id = fields.Many2one('res.currency', string='Moneda', default=lambda self: self.env.company.currency_id)
    journal_id = fields.Many2one('account.journal', string='Método de Pago', domain=[('type', 'in', ('bank', 'cash'))], required=True)
    payment_date = fields.Date(string='Fecha de Pago', default=fields.Date.context_today)
    invoice_ids = fields.Many2many('account.move', string='Facturas Relacionadas', domain=[('move_type', '=', 'out_invoice'), ('payment_state', '!=', 'paid')])
    universal_payment_ref = fields.Char(string='Referencia Bancaria')
    state = fields.Selection([
        ('draft', 'Pendiente'),
        ('confirmed', 'Confirmado'),
        ('cancelled', 'Cancelado')
    ], string='Estado', default='draft')
    payment_id = fields.Many2one('account.payment', string='Pago Generado', readonly=True)

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if vals.get('name', _('Nuevo')) == _('Nuevo'):
                vals['name'] = self.env['ir.sequence'].next_by_code('account.payment.notification') or _('Nuevo')
        return super().create(vals_list)

    def action_confirm_payment(self):
        self.ensure_one()
        if self.state != 'draft':
            raise UserError(_('Esta notificación ya ha sido procesada.'))

        # Use the company from the journal (Victoria Demo usually)
        company = self.journal_id.company_id
        
        payment_vals = {
            'payment_type': 'inbound',
            'partner_type': 'customer',
            'partner_id': self.partner_id.id,
            'amount': self.amount,
            'journal_id': self.journal_id.id,
            'memo': self.universal_payment_ref or f'PWA Notification: {self.name}',
            'currency_id': self.currency_id.id,
            'date': self.payment_date,
            'company_id': company.id,
        }
        
        # Create and Post with explicit company context
        payment = self.env['account.payment'].with_company(company).create(payment_vals)
        try:
            payment.action_post()
        except Exception as e:
            # Fallback if there's a problem posting (like missing accounts again)
            raise UserError(_("Error al contabilizar el pago: %s") % str(e))
        
        # Ensure we have a move_id before attempting reconciliation
        if payment.move_id:
            # Link to invoices if selected
            if self.invoice_ids:
                for invoice in self.invoice_ids:
                    # Filter lines that belong to the receivable account
                    destination_account = payment.destination_account_id
                    
                    lines = (payment.move_id.line_ids + invoice.line_ids).filtered(
                        lambda l: l.account_id == destination_account and not l.reconciled
                    )
                    
                    if len(lines) >= 2:
                        lines.reconcile()
        
        self.write({
            'state': 'confirmed',
            'payment_id': payment.id
        })

    def action_cancel(self):
        self.write({'state': 'cancelled'})
