from odoo import models, fields, api, _
from odoo.exceptions import UserError
from datetime import date
import urllib.parse
import re

class AccountMove(models.Model):
    _inherit = 'account.move'

    universal_traffic_light = fields.Selection([
        ('green', 'Al Día'),
        ('yellow', 'Pendiente (Mora Baja)'),
        ('red', 'Crítico (Mora Alta)')
    ], string="Estado de Mora", compute='_compute_traffic_light', store=False)

    @api.depends('invoice_date_due', 'payment_state')
    def _compute_traffic_light(self):
        yellow_days = int(self.env['ir.config_parameter'].sudo().get_param('universal_accounts_control.yellow_alert_days', 5))
        red_days = int(self.env['ir.config_parameter'].sudo().get_param('universal_accounts_control.red_alert_days', 15))
        today = fields.Date.today()

        for move in self:
            if move.payment_state in ('paid', 'in_payment', 'reversed') or not move.invoice_date_due:
                move.universal_traffic_light = 'green'
                continue

            days_overdue = (today - move.invoice_date_due).days

            if days_overdue < yellow_days:
                move.universal_traffic_light = 'green'
            elif days_overdue < red_days:
                move.universal_traffic_light = 'yellow'
            else:
                move.universal_traffic_light = 'red'

    def action_send_whatsapp_reminder(self):
        self.ensure_one()
        
        # Check if enabled
        enabled = self.env['ir.config_parameter'].sudo().get_param('universal_accounts_control.whatsapp_enabled')
        if not enabled:
            raise UserError(_("Los recordatorios por WhatsApp están desactivados en la Configuración."))
            
        # Get template
        template_id = int(self.env['ir.config_parameter'].sudo().get_param('universal_accounts_control.default_wa_template_id', 0))
        if not template_id:
            raise UserError(_("No se ha configurado una Plantilla de WhatsApp por defecto. Ve a Configuración de Control de Cuentas."))
            
        template = self.env['universal.whatsapp.template'].browse(template_id)
        if not template.exists() or not template.body:
            raise UserError(_("La Plantilla de WhatsApp por defecto no existe o está vacía."))
            
        # Get phone number
        phone = getattr(self.partner_id, 'mobile', False) or getattr(self.partner_id, 'phone', False)
        if not phone:
            raise UserError(_("El cliente %s no tiene número de teléfono registrado.") % self.partner_id.name)
            
        # Sanitize phone number (remove everything except numbers and '+')
        sanitized_phone = re.sub(r'[^\d+]', '', phone)
        # Assuming country code is present or default to local (improve as needed)
        
        # Process message variables
        message = template.body
        message = message.replace('{{partner_name}}', self.partner_id.name or '')
        message = message.replace('{{amount_residual}}', str(self.amount_residual))
        message = message.replace('{{currency_symbol}}', self.currency_id.symbol or '')
        message = message.replace('{{invoice_name}}', self.name or '')
        message = message.replace('{{company_name}}', self.company_id.name or '')
        
        encoded_message = urllib.parse.quote(message)
        
        # Open URL
        url = f"https://wa.me/{sanitized_phone}?text={encoded_message}"
        
        return {
            'type': 'ir.actions.act_url',
            'url': url,
            'target': 'new',
        }

