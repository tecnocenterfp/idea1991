# -*- coding: utf-8 -*-
import json
import logging
from odoo import http
from odoo.http import request

_logger = logging.getLogger(__name__)

class UbsMegaPosV2TerminalController(http.Controller):

    @http.route('/pos/v2/terminal', type='http', auth='public', website=True)
    def mega_pos_v2_public_terminal(self, **kwargs):
        """Independient public terminal for Sellers without Odoo credentials."""
        # Find the first valid V2 config
        config = request.env['pos.config'].sudo().search([('ubs_mega_v2_enabled', '=', True)], limit=1)
        if not config:
            return request.not_found()

        # Find an open session for this config
        session = request.env['pos.session'].sudo().search([
            ('config_id', '=', config.id),
            ('state', 'in', ['opening_control', 'opened'])
        ], limit=1)

        if not session:
            return "No open POS session available for the terminal. Ask a Manager to open the cash register first."

        return request.render('ubs_mega_pos_v2.terminal_index', {
            'config_id': config.id,
            'session_id': session.id,
        })

    @http.route('/pos/v2/terminal/verify', type='json', auth='public', methods=['POST'])
    def verify_pin(self, pin):
        """Verify PIN for standalone terminal access."""
        pos_user = request.env['ubs.pos.v2.user'].sudo().search([])
        import hashlib
        hashed_input = hashlib.sha256(pin.encode()).hexdigest()
        
        valid_user = pos_user.filtered(lambda u: u.pin == hashed_input)
        
        if valid_user:
            user = valid_user[0]
            # Set the user ID in the session to simulate login
            request.session['ubs_pos_user_id'] = user.id
            return {
                'success': True,
                'user_id': user.id,
                'role': user.role,
                'name': user.name
            }
        else:
            return {'success': False, 'error': 'PIN Incorrecto'}

    @http.route('/pos/v2/terminal/access', type='http', auth='public', website=True)
    def terminal_access(self, uid=None, **kwargs):
        """Redirects the authenticated user to the POS UI."""
        if not uid or not request.session.get('ubs_pos_user_id'):
            return request.redirect('/pos/v2/terminal')
            
        # Verify the user exists
        user = request.env['ubs.pos.v2.user'].sudo().browse(int(uid))
        if not user.exists() or request.session.get('ubs_pos_user_id') != user.id:
            return request.redirect('/pos/v2/terminal')

        # Find the open session to direct them to
        config = request.env['pos.config'].sudo().search([('ubs_mega_v2_enabled', '=', True)], limit=1)
        if config:
            return request.redirect(f'/mega_pos_v2/ui/{config.id}')
        
        return "Configuración no encontrada."
