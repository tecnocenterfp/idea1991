from odoo import fields, models

class ResConfigSettings(models.TransientModel):
    _inherit = 'res.config.settings'

    # Universal Core Engine Settings
    universal_print_format = fields.Selection(
        [('a4', 'A4'), ('legal', 'Oficio / Legal')],
        string="Formato de Impresión Universal",
        default='a4',
        config_parameter='universal_core_engine.print_format',
        help="Define el tamaño de papel predeterminado para todos los reportes del sistema."
    )

    universal_primary_color = fields.Char(
        string="Color Primario (Hex)",
        default="#1abc9c",
        config_parameter='universal_core_engine.primary_color',
        help="Color principal para botones y encabezados."
    )

    universal_secondary_color = fields.Char(
        string="Color Secundario (Hex)",
        default="#2E3B4E",
        config_parameter='universal_core_engine.secondary_color',
        help="Color para barras laterales y acentos."
    )

    def get_values(self):
        res = super(ResConfigSettings, self).get_values()
        # Fallback to defaults if parameters are missing
        params = self.env['ir.config_parameter'].sudo()
        res.update(
            universal_print_format=params.get_param('universal_core_engine.print_format', 'a4'),
            universal_primary_color=params.get_param('universal_core_engine.primary_color', '#1abc9c'),
            universal_secondary_color=params.get_param('universal_core_engine.secondary_color', '#2E3B4E'),
        )
        return res

    def set_values(self):
        super(ResConfigSettings, self).set_values()
        # Apply Paper Format to Company
        if self.universal_print_format:
            format_xml_id = 'universal_core_engine.paperformat_universal_a4'
            if self.universal_print_format == 'legal':
                format_xml_id = 'universal_core_engine.paperformat_universal_legal'
            
            paperformat = self.env.ref(format_xml_id, raise_if_not_found=False)
            if paperformat:
                # Set as default for the current company
                self.env.company.write({'paperformat_id': paperformat.id})
                # Optional: Update all reports to use this format if they don't have specific overrides
                # self.env['ir.actions.report'].search([]).write({'paperformat_id': paperformat.id})
