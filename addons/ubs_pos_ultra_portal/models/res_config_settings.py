# -*- coding: utf-8 -*-
from odoo import models, fields

class ResConfigSettings(models.TransientModel):
    _inherit = 'res.config.settings'

    ubs_portal_active = fields.Boolean(string="Portal UBS Activo", config_parameter='ubs_pos_ultra_portal.active', default=True)
    ubs_portal_allow_guest = fields.Boolean(string="Permitir Consulta Invitado", config_parameter='ubs_pos_ultra_portal.allow_guest')
    ubs_portal_auto_sync = fields.Boolean(string="Sincronización Automática", config_parameter='ubs_pos_ultra_portal.auto_sync', default=True)
