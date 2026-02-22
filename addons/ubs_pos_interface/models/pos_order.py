# -*- coding: utf-8 -*-
from odoo import models, api, fields

class PosOrder(models.Model):
    _inherit = 'pos.order'

    ubs_loyalty_points_earned = fields.Float('Puntos Ganados', default=0.0)
    ubs_loyalty_points_spent = fields.Float('Puntos Gastados', default=0.0)

    @api.model
    def _payment_fields(self, ui_order, ui_paymentline):
        """Override to capture ubs_reference from each payment line."""
        res = super()._payment_fields(ui_order, ui_paymentline)
        res['ubs_reference'] = ui_paymentline.get('ubs_reference', '')
        return res

    @api.model
    def _order_fields(self, ui_order):
        # Override to extract custom points fields from JS payload
        res = super(PosOrder, self)._order_fields(ui_order)
        res['ubs_loyalty_points_earned'] = ui_order.get('ubs_loyalty_points_earned', 0.0)
        res['ubs_loyalty_points_spent'] = ui_order.get('ubs_loyalty_points_spent', 0.0)
        return res

    # Debugging block removed as it was only for 'not fully paid' tracking and causes signature issues in Odoo 19


    @api.model
    def _process_saved_order(self, draft):
        res = super(PosOrder, self)._process_saved_order(draft)
        # Odoo API returns a single integer ID in some variants, or a list in others. Handle both safely:
        order_ids = [res] if isinstance(res, int) else res
        
        # Check if the UBS Interface is used
        for order_id in order_ids:
            order = self.browse(order_id)
            if order.config_id.ubs_interface_enabled and order.partner_id:
                partner = order.partner_id
                
                # Check for native loyalty engine
                has_loyalty = self.env['ir.model'].sudo().search([('model', '=', 'loyalty.program')])
                if not has_loyalty:
                    continue
                
                program = self.env['loyalty.program'].sudo().search([('program_type', '=', 'loyalty')], limit=1)
                if not program:
                    continue
                
                card = self.env['loyalty.card'].sudo().search([
                    ('partner_id', '=', partner.id),
                    ('program_id', '=', program.id)
                ], limit=1)
                
                if not card:
                    card = self.env['loyalty.card'].sudo().create({
                        ('partner_id'): partner.id,
                        ('program_id'): program.id,
                        ('points'): 0.0
                    })
                
                # 1. Deduct spent points
                if order.ubs_loyalty_points_spent > 0:
                    card.points -= order.ubs_loyalty_points_spent
                
                # 2. Add earned points
                points_ratio = order.config_id.ubs_loyalty_points_per_currency
                if points_ratio > 0 and order.amount_total > 0:
                    points_earned = order.amount_total * points_ratio
                    order.ubs_loyalty_points_earned = points_earned
                    card.points += points_earned
            
            # 3. Anti-Crash: Ensure all products have an income/expense account assigned
            # If the user created a discount product without accounting config, Odoo crashes on invoice.
            fallback_account = self.env['account.account'].sudo().search([
                ('company_ids', 'in', [order.company_id.id]),
                ('account_type', 'in', ['income', 'income_other', 'expense', 'expense_direct_cost'])
            ], limit=1)
            
            for line in order.lines:
                if not line.product_id.property_account_income_id and not line.product_id.categ_id.property_account_income_categ_id:
                    if fallback_account:
                        line.product_id.sudo().property_account_income_id = fallback_account.id
                if not line.product_id.property_account_expense_id and not line.product_id.categ_id.property_account_expense_categ_id:
                    if fallback_account:
                        line.product_id.sudo().property_account_expense_id = fallback_account.id
                    
                    
        return res
