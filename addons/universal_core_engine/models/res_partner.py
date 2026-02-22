from odoo import models, fields, api
from datetime import timedelta, date

class ResPartner(models.Model):
    _inherit = 'res.partner'

    # Identity Fields
    universal_id_type = fields.Selection([
        ('rif', 'RIF'),
        ('cedula', 'Cédula de Identidad'),
        ('passport', 'Pasaporte'),
        ('license', 'Licencia de Conducir')
    ], string="Tipo de Documento", default='cedula')

    universal_id_number = fields.Char(string="Número de Documento")
    
    # License Specifics
    universal_license_type = fields.Selection([
        ('2nd', '2da'),
        ('3rd', '3era'),
        ('4th', '4ta'),
        ('5th', '5ta')
    ], string="Grado de Licencia")
    
    universal_license_expiration = fields.Date(string="Vencimiento de Licencia")

    @api.onchange('universal_id_type', 'universal_id_number')
    def _onchange_universal_id(self):
        """Auto-fill standard VAT field if RIF is selected"""
        if self.universal_id_type == 'rif' and self.universal_id_number:
            self.vat = self.universal_id_number

    @api.model
    def _cron_check_license_expiration(self):
        """Cron job to check for expired licenses"""
        today = date.today()
        # Find partners whose license looks like it expires in 30, 7, or 0 days
        partners = self.search([
            ('universal_license_expiration', '!=', False),
            ('universal_id_type', '=', 'license')
        ])
        
        for partner in partners:
            days_left = (partner.universal_license_expiration - today).days
            if days_left in [30, 7, 0]:
                # In a real implementation, this would send an email or creates an activity
                # For now we log it or rely on the Documents Manager to handle the notification logic universally
                # But per spec, we raise an alert here.
                description = f"La licencia de {partner.name} vence en {days_left} días."
                partner.activity_schedule(
                    'mail.mail_activity_data_todo',
                    user_id=self.env.user.id,
                    summary="Alerta de Vencimiento de Licencia",
                    note=description,
                    date_deadline=today
                )
