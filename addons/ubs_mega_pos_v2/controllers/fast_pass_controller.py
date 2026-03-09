# -*- coding: utf-8 -*-
from odoo import http, _
from odoo.http import request
import logging
import json
import hashlib

_logger = logging.getLogger(__name__)

class FastPassController(http.Controller):

    @http.route(['/mega_pos_v2/fast_pass', '/pos/v2/login', '/pos/ui/login'], auth='public', type='http', methods=['GET'])
    def fast_pass_landing(self, **kwargs):
        """Renderiza la landing page de acceso rápido (teclado numérico)."""
        return request.render('ubs_mega_pos_v2.fast_pass_landing', {
            'error': kwargs.get('error'),
            'company': request.env.company,
        })

    @http.route('/mega_pos_v2/fast_pass/authenticate', auth='public', type='http', methods=['POST'], csrf=False)
    def fast_pass_authenticate(self, code=None, **kwargs):
        """Valida el código de 6 dígitos e inicia sesión (desde ubs.pos.v2.user)."""
        if not code or len(code) != 6:
            return request.redirect('/pos/v2/login?error=Código+inválido')

        hashed_code = hashlib.sha256(code.encode()).hexdigest()
        pos_user = request.env['ubs.pos.v2.user'].sudo().search([
            ('pin', '=', hashed_code),
        ], limit=1)

        if not pos_user:
            return request.redirect('/pos/v2/login?error=PIN+incorrecto')

        # Autenticación manual por UID (Si tiene usuario de Odoo vinculado)
        user = pos_user.user_id
        if user:
            request.session.uid = user.id
            request.session.login = user.login
            request.session.context = user.context_get()
        
        request.session.ubs_pos_user_id = pos_user.id
        request.session.ubs_pos_user_role = pos_user.role
        
        # Buscar el primer POS habilitado para la empresa del usuario
        pos_config = request.env['pos.config'].sudo().search([
            ('company_id', '=', pos_user.company_id.id),
            ('ubs_mega_v2_enabled', '=', True)
        ], limit=1)

        if not pos_config:
            return request.redirect('/pos/v2/login?error=No+hay+POS+configurado')

        return request.redirect(f'/mega_pos_v2/ui/{pos_config.id}')

    @http.route('/mega_pos_v2/fast_pass/link/<string:token>', auth='public', type='http', methods=['GET'])
    def fast_pass_token_login(self, token, **kwargs):
        """Acceso directo vía link con token UUID (Desde ubs.pos.v2.user)."""
        if not token:
            return request.not_found()

        pos_user = request.env['ubs.pos.v2.user'].sudo().search([
            ('access_token', '=', token),
        ], limit=1)

        if not pos_user:
            return request.render('ubs_mega_pos_v2.error_page', {
                'message': 'Token de acceso inválido o expirado.'
            })

        # Autenticar
        user = pos_user.user_id
        if user:
            request.session.uid = user.id
            request.session.login = user.login
            request.session.context = user.context_get()
        
        request.session.ubs_pos_user_id = pos_user.id
        request.session.ubs_pos_user_role = pos_user.role
        
        pos_config = request.env['pos.config'].sudo().search([
            ('company_id', '=', pos_user.company_id.id),
            ('ubs_mega_v2_enabled', '=', True)
        ], limit=1)

        if not pos_config:
            return request.render('ubs_mega_pos_v2.error_page', {
                'message': 'No se encontró un POS activo para su empresa.'
            })

        return request.redirect(f'/mega_pos_v2/ui/{pos_config.id}')
