from odoo import fields, models

class ResConfigSettings(models.TransientModel):
    _inherit = 'res.config.settings'

    universal_yellow_alert_days = fields.Integer(
        string="Días para Alerta Amarilla (Mora)",
        default=5,
        config_parameter='universal_accounts_control.yellow_alert_days',
        help="Número de días después del vencimiento para mostrar alerta amarilla."
    )

    universal_red_alert_days = fields.Integer(
        string="Días para Alerta Roja (Crítico)",
        default=15,
        config_parameter='universal_accounts_control.red_alert_days',
        help="Número de días después del vencimiento para mostrar alerta roja."
    )

    universal_default_credit_limit = fields.Float(
        string="Límite de Crédito por Defecto",
        default=500.0,
        config_parameter='universal_accounts_control.default_credit_limit',
        help="Límite de crédito inicial para nuevos clientes."
    )

    universal_whatsapp_enabled = fields.Boolean(
        string="Habilitar Recordatorios WhatsApp",
        default=False,
        config_parameter='universal_accounts_control.whatsapp_enabled',
        help="Permite enviar mensajes de WhatsApp desde el Semáforo de Morosidad."
    )

    universal_default_wa_template_id = fields.Many2one(
        'universal.whatsapp.template',
        string="Plantilla de WhatsApp por Defecto",
        config_parameter='universal_accounts_control.default_wa_template_id',
        help="Plantilla que se usará automáticamente al oprimir el botón de WhatsApp."
    )
