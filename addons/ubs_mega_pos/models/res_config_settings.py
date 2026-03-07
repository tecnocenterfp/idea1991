# -*- coding: utf-8 -*-
from odoo import fields, models


class UbsMegaResConfigSettings(models.TransientModel):
    _inherit = 'res.config.settings'

    # Campos relacionados a pos.config (los ajustes de TPV en Odoo 17+ suelen funcionar así)
    ubs_pwa_force_nacional_1to1 = fields.Boolean(
        related='pos_config_id.ubs_pwa_force_nacional_1to1',
        readonly=False,
    )
    ubs_pwa_require_customer = fields.Boolean(
        related='pos_config_id.ubs_pwa_require_customer',
        readonly=False,
    )
    ubs_pwa_show_margin = fields.Boolean(
        related='pos_config_id.ubs_pwa_show_margin',
        readonly=False,
    )
