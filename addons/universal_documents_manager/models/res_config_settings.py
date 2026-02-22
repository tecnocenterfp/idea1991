from odoo import fields, models

class ResConfigSettings(models.TransientModel):
    _inherit = 'res.config.settings'

    universal_docs_clean_archived = fields.Boolean(
        string="Auto-Archivar Vencidos",
        default=False,
        config_parameter='universal_documents_manager.clean_archived',
        help="Si se activa, los documentos vencidos hace más de 1 año se archivarán automáticamente."
    )
