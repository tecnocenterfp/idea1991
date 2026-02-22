from odoo import fields, models

class ResConfigSettings(models.TransientModel):
    _inherit = 'res.config.settings'

    universal_workshop_default_warehouse_id = fields.Many2one(
        'stock.warehouse',
        string="Almacén de Repuestos por Defecto",
        config_parameter='universal_workshop_360.default_warehouse_id',
        help="Almacén desde donde se consumen los repuestos del taller."
    )
