# -*- coding: utf-8 -*-
from odoo import models, api, fields
from datetime import datetime, time

class DetailedSalesReport(models.AbstractModel):
    _name = 'report.ubs_pos_interface.report_detailed_sales_template'
    _description = 'Modelo para preparar valores del Reporte Detallado de Ventas'

    @api.model
    def _get_report_values(self, docids, data=None):
        if not data or 'form' not in data:
            # Fallback for direct calls
            orders = self.env['pos.order'].browse(docids)
            return {
                'doc_ids': docids,
                'doc_model': 'pos.order',
                'docs': orders,
                'data': {'form': {'date': fields.Date.today(), 'pos_name': 'Manual'}},
            }

        # Fetch orders using the logic from the wizard
        date_str = data['form'].get('date')
        date_obj = fields.Date.from_string(date_str)
        pos_config_id = data['form'].get('pos_config_id')

        # Create datetime range for the whole day
        start_dt = datetime.combine(date_obj, time.min)
        stop_dt = datetime.combine(date_obj, time.max)

        domain = [
            ('date_order', '>=', start_dt),
            ('date_order', '<=', stop_dt),
            ('state', 'in', ['paid', 'done', 'invoiced'])
        ]
        if pos_config_id:
            domain.append(('config_id', '=', pos_config_id))

        orders = self.env['pos.order'].search(domain, order='date_order asc')
        
        # Classify for templates
        sales = orders.filtered(lambda o: o.amount_total >= 0)
        refunds = orders.filtered(lambda o: o.amount_total < 0)

        return {
            'doc_ids': orders.ids,
            'doc_model': 'pos.order',
            'docs': orders,
            'sales_orders': sales,
            'refund_orders': refunds,
            'data': data,
        }
