# -*- coding: utf-8 -*-
from odoo import models, api, fields
from datetime import datetime, time

class LoyaltyReport(models.AbstractModel):
    _name = 'report.ubs_pos_interface.report_loyalty_points_template'
    _description = 'Modelo para Reporte de Puntos de Lealtad'

    @api.model
    def _get_report_values(self, docids, data=None):
        if not data or 'form' not in data:
            return {}

        start_date_str = data['form'].get('start_date')
        end_date_str = data['form'].get('end_date')

        start_dt = datetime.combine(fields.Date.from_string(start_date_str), time.min)
        stop_dt = datetime.combine(fields.Date.from_string(end_date_str), time.max)

        domain = [
            ('date_order', '>=', start_dt),
            ('date_order', '<=', stop_dt),
            ('state', 'in', ['paid', 'done', 'invoiced']),
            '|',
            ('ubs_loyalty_points_earned', '>', 0),
            ('ubs_loyalty_points_spent', '>', 0)
        ]

        orders = self.env['pos.order'].search(domain, order='date_order asc')
        
        # Agrupar por cliente
        grouped_data = {}
        for order in orders:
            if not order.partner_id:
                continue
                
            partner_id = order.partner_id.id
            if partner_id not in grouped_data:
                grouped_data[partner_id] = {
                    'partner_name': order.partner_id.name,
                    'partner_vat': order.partner_id.vat,
                    'points_earned': 0.0,
                    'points_spent': 0.0,
                    'current_balance': order.partner_id.ubs_loyalty_points
                }
            
            grouped_data[partner_id]['points_earned'] += order.ubs_loyalty_points_earned
            grouped_data[partner_id]['points_spent'] += order.ubs_loyalty_points_spent

        # Convert dict to sorted list
        loyalty_records = list(grouped_data.values())
        loyalty_records.sort(key=lambda x: x['partner_name'])

        return {
            'doc_ids': docids,
            'doc_model': 'ubs.loyalty.report.wizard',
            'start_date': start_date_str,
            'end_date': end_date_str,
            'loyalty_records': loyalty_records,
            'data': data,
        }
