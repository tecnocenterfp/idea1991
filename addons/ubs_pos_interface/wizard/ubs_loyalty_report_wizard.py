# -*- coding: utf-8 -*-
from odoo import models, fields, api

class UbsLoyaltyReportWizard(models.TransientModel):
    _name = 'ubs.loyalty.report.wizard'
    _description = 'Wizard para Reporte de Puntos de Lealtad'

    start_date = fields.Date(string='Fecha Inicio', required=True, default=fields.Date.context_today)
    end_date = fields.Date(string='Fecha Fin', required=True, default=fields.Date.context_today)

    def action_generate_report(self):
        data = {
            'form': self.read(['start_date', 'end_date'])[0]
        }
        return self.env.ref('ubs_pos_interface.action_report_loyalty_points').report_action(self, data=data)
