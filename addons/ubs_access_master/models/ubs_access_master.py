# -*- coding: utf-8 -*-
from odoo import models, fields, api

class ResUsers(models.Model):
    _inherit = 'res.users'

    ubs_access_profile = fields.Selection([
        ('external', 'Consultor Externo (Solo Portal)'),
        ('seller', 'Vendedor de Sede (POS + Local)'),
        ('manager', 'Gerente de Sucursal (Full Sede)'),
        ('custom', 'Personalizado'),
    ], string='Perfil de Acceso UBS', default='custom', tracking=True)

    # Granular Controls
    ubs_kiosk_mode = fields.Boolean('Bloqueo Modo Kiosko', help='Fuerza redirección al portal tras login.')
    ubs_can_see_other_stocks = fields.Boolean('Ver Stock de Otras Sedes')
    ubs_can_edit_prices = fields.Boolean('Permitir Editar Precios')
    ubs_manage_partners = fields.Boolean('Gestión de Clientes en Portal')

    @api.onchange('ubs_access_profile')
    def _onchange_ubs_access_profile(self):
        if self.ubs_access_profile == 'external':
            self.ubs_kiosk_mode = True
            self.ubs_can_see_other_stocks = False
            self.ubs_can_edit_prices = False
            self.ubs_manage_partners = True
        elif self.ubs_access_profile == 'seller':
            self.ubs_kiosk_mode = False
            self.ubs_can_see_other_stocks = True
            self.ubs_can_edit_prices = False
            self.ubs_manage_partners = True
        elif self.ubs_access_profile == 'manager':
            self.ubs_kiosk_mode = False
            self.ubs_can_see_other_stocks = True
            self.ubs_can_edit_prices = True
            self.ubs_manage_partners = True

    def write(self, vals):
        # Prevent infinite recursion during group sync
        if self._context.get('ubs_skip_sync'):
            return super(ResUsers, self).write(vals)

        res = super(ResUsers, self).write(vals)
        
        # Check if any ubs fields changed
        ubs_fields = ['ubs_access_profile', 'ubs_kiosk_mode', 'ubs_can_see_other_stocks', 
                      'ubs_can_edit_prices', 'ubs_manage_partners']
        
        if any(f in vals for f in ubs_fields):
            group_portal = self.env.ref('ubs_order_portal.group_ubs_portal_user', raise_if_not_found=False)
            group_internal = self.env.ref('base.group_user', raise_if_not_found=False)
            group_pos_user = self.env.ref('point_of_sale.group_pos_user', raise_if_not_found=False)
            group_sale_user = self.env.ref('sales_team.group_sale_salesman', raise_if_not_found=False)

            for user in self:
                groups_to_add = []
                groups_to_remove = []

                if group_portal:
                    groups_to_add.append(group_portal.id)

                if user.ubs_access_profile == 'external' or user.ubs_kiosk_mode:
                    if group_internal: groups_to_remove.append(group_internal.id)
                else:
                    if group_internal: groups_to_add.append(group_internal.id)

                if user.ubs_access_profile in ['seller', 'manager']:
                    if group_pos_user: groups_to_add.append(group_pos_user.id)
                    if group_sale_user: groups_to_add.append(group_sale_user.id)
                elif user.ubs_access_profile == 'external':
                    if group_pos_user: groups_to_remove.append(group_pos_user.id)
                    if group_sale_user: groups_to_remove.append(group_sale_user.id)

                # Applying changes using context to avoid recursion
                sync_vals = {}
                if groups_to_add:
                    sync_vals['group_ids'] = [(4, gid) for gid in groups_to_add]
                if groups_to_remove:
                    # Initialize group_ids if not already in sync_vals
                    if 'group_ids' not in sync_vals:
                        sync_vals['group_ids'] = []
                    sync_vals['group_ids'] += [(3, gid) for gid in groups_to_remove]

                if sync_vals:
                    user.with_context(ubs_skip_sync=True).write(sync_vals)
        
        return res
