from odoo import models, fields, api

class UniversalWhatsappTemplate(models.Model):
    _name = 'universal.whatsapp.template'
    _description = 'Plantilla de WhatsApp para Cobranza'

    name = fields.Char(string='Nombre de la Plantilla', required=True)
    body = fields.Text(
        string='Mensaje', 
        required=True,
        help="Cuerpo del mensaje. Usa variables como {{partner_name}}, {{amount_residual}}, {{currency_symbol}}, {{invoice_name}}, {{company_name}}."
    )
    active = fields.Boolean(default=True, string='Activo')
