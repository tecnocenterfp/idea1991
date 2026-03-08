# -*- coding: utf-8 -*-
from odoo import models, api, fields
import logging

_logger = logging.getLogger(__name__)


class PosOrder(models.Model):
    _inherit = 'pos.order'

    ubs_loyalty_points_earned = fields.Float('Puntos Ganados', default=0.0)
    ubs_loyalty_points_spent = fields.Float('Puntos Gastados', default=0.0)
    
    ubs_audit_status = fields.Selection([
        ('ok', 'Correcto'),
        ('alert', 'Discrepancia detectada'),
        ('none', 'No aplica')
    ], string='Estado de Auditoría PWA', compute='_compute_ubs_audit_status', store=True)
    
    ubs_audit_log = fields.Text('Log de Auditoría', compute='_compute_ubs_audit_status', store=True)
    
    ubs_sale_order_id = fields.Many2one('sale.order', string='Pedido PWA', compute='_compute_ubs_audit_status', store=True)
    ubs_pwa_date = fields.Datetime('Fecha Pedido PWA', compute='_compute_ubs_audit_status', store=True)
    ubs_payment_summary = fields.Char('Métodos de Pago', compute='_compute_ubs_audit_status', store=True)

    @api.depends('lines', 'lines.qty', 'pos_reference', 'payment_ids', 'payment_ids.amount')
    def _compute_ubs_audit_status(self):
        for order in self:
            # Buscar el Sale Order vinculado
            so = self.env['sale.order'].sudo().search([
                '|', ('name', '=', order.pos_reference), ('name', '=', order.name)
            ], limit=1)
            
            # Si no hay SO directo, buscamos por referencia en la nota o si Odoo lo vinculó
            if not so and hasattr(order, 'sale_order_ids') and order.sale_order_ids:
                so = order.sale_order_ids[0]

            if not so or 'Portal PWA' not in (so.origin or ''):
                order.ubs_audit_status = 'none'
                order.ubs_audit_log = ""
                order.ubs_sale_order_id = False
                order.ubs_pwa_date = False
                order.ubs_payment_summary = False
                continue
            
            order.ubs_sale_order_id = so.id
            order.ubs_pwa_date = so.date_order
            order.ubs_payment_summary = ", ".join(order.payment_ids.mapped('payment_method_id.name'))
            
            # Comparar líneas
            so_lines = {l.product_id.id: l.product_uom_qty for l in so.order_line}
            pos_lines = {l.product_id.id: sum(order.lines.filtered(lambda x: x.product_id.id == l.product_id.id).mapped('qty')) for l in order.lines}
            
            diffs = []
            status = 'ok'
            
            for pid, qty in so_lines.items():
                p_name = self.env['product.product'].sudo().browse(pid).display_name
                if pid not in pos_lines:
                    status = 'alert'
                    diffs.append(f"[-] Producto ELIMINADO: {p_name} (se pidieron {qty} uds)")
                elif pos_lines[pid] < qty:
                    status = 'alert'
                    diffs.append(f"[-] Cantidad REDUCIDA: {p_name} (PWA: {qty} -> POS: {pos_lines[pid]})")
                elif pos_lines[pid] > qty:
                    diffs.append(f"[+] Cantidad AUMENTADA: {p_name} (PWA: {qty} -> POS: {pos_lines[pid]})")

            # Check for new items added by cashier
            for pid in pos_lines:
                if pid not in so_lines:
                    p_name = self.env['product.product'].sudo().browse(pid).display_name
                    diffs.append(f"[+] Producto ADICIONAL: {p_name} ({pos_lines[pid]} uds)")

            order.ubs_audit_status = status
            order.ubs_audit_log = "\n".join(diffs) if diffs else "Todo coincide correctamente."

    @api.model
    def _payment_fields(self, ui_order, ui_paymentline):
        res = super()._payment_fields(ui_order, ui_paymentline)
        res['ubs_reference'] = ui_paymentline.get('ubs_reference', '')
        return res

    @api.model
    def _order_fields(self, ui_order):
        res = super()._order_fields(ui_order)
        res['ubs_loyalty_points_earned'] = ui_order.get('ubs_loyalty_points_earned', 0.0)
        res['ubs_loyalty_points_spent'] = ui_order.get('ubs_loyalty_points_spent', 0.0)
        return res

    # --- Extensiones de Estado ---
    state = fields.Selection(selection_add=[('review', 'Revisión')], ondelete={'review': 'set default'})

    def action_pos_order_invoice(self):
        """Sobreescritura para automatizar el POST de la factura y manejar fallos."""
        res = super(PosOrder, self).action_pos_order_invoice()
        for order in self:
            if order.account_move:
                try:
                    # Intentar postear inmediatamente la factura
                    if order.account_move.state == 'draft':
                        order.account_move.action_post()
                        _logger.info("MEGA POS: Factura %s posteada automáticamente para orden %s", order.account_move.name, order.name)
                except Exception as e:
                    _logger.error("MEGA POS: Error al postear factura %s: %s. Moviedo orden a estado Revisión.", order.account_move.name, e)
                    order.write({'state': 'review'})
        return res

    def _post_process_mega_pos_loyalty(self):
        for order in self:
            # --- Lealtad ---
            _logger.info("MEGA POS _post_process_mega_pos_loyalty para orden %s. Spent: %s", order.name, order.ubs_loyalty_points_spent)
            if order.config_id.ubs_mega_enabled and order.partner_id:
                partner = order.partner_id
                has_loyalty = self.env['ir.model'].sudo().search([('model', '=', 'loyalty.program')])
                if has_loyalty:
                    # Buscamos TODOS los programas tipo loyalty para asegurarnos de que la tarjeta coincida con uno
                    programs = self.env['loyalty.program'].sudo().search([('program_type', '=', 'loyalty')])
                    if programs:
                        card = self.env['loyalty.card'].sudo().search([
                            ('partner_id', '=', partner.id),
                            ('program_id', 'in', programs.ids),
                        ], order='points desc', limit=1)
                        
                        _logger.info("MEGA POS Tarjeta encontrada: %s Para socio %s. Puntos actuales: %s", card, partner.name, card.points if card else 'NO TIENE')

                        if not card:
                            card = self.env['loyalty.card'].sudo().create({
                                'partner_id': partner.id,
                                'program_id': programs[0].id,
                                'points': 0.0,
                            })
                            
                        if order.ubs_loyalty_points_spent > 0:
                            card.points -= order.ubs_loyalty_points_spent
                            _logger.info("MEGA POS Puntos Restados. Tarjeta actual Pts: %s", card.points)
                            
                        ratio = order.config_id.ubs_loyalty_points_per_currency
                        if ratio > 0 and order.amount_total > 0:
                            earned = order.amount_total * ratio
                            card.points += earned
                            order.ubs_loyalty_points_earned = earned
                            _logger.info("MEGA POS Puntos Sumados: %s. Tarjeta actual Pts: %s", earned, card.points)
            fallback_account = self.env['account.account'].sudo().search([
                ('company_ids', 'in', [order.company_id.id]),
                ('account_type', 'in', ['income', 'income_other', 'expense', 'expense_direct_cost']),
            ], limit=1)
            for line in order.lines:
                if (not line.product_id.property_account_income_id and
                        not line.product_id.categ_id.property_account_income_categ_id):
                    if fallback_account:
                        line.product_id.sudo().property_account_income_id = fallback_account.id
                if (not line.product_id.property_account_expense_id and
                        not line.product_id.categ_id.property_account_expense_categ_id):
                    if fallback_account:
                        line.product_id.sudo().property_account_expense_id = fallback_account.id
        return True
