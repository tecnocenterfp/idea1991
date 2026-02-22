# -*- coding: utf-8 -*-
from odoo import models, fields, api

class UbsSalesReportWizard(models.TransientModel):
    _name = 'ubs.sales.report.wizard'
    _description = 'Wizard para Reporte Detallado de Ventas'

    date = fields.Date(string='Día', default=fields.Date.context_today, required=True)
    pos_config_id = fields.Many2one('pos.config', string='Caja / Punto de Venta')

    def action_generate_report(self):
        self.ensure_one()
        data = {
            'form': {
                'date': self.date,
                'pos_config_id': self.pos_config_id.id if self.pos_config_id else False,
                'pos_name': self.pos_config_id.name if self.pos_config_id else 'Todas las cajas',
            }
        }
        return self.env.ref('ubs_pos_interface.action_report_detailed_sales').report_action([], data=data)
