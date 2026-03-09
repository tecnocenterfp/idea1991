# -*- coding: utf-8 -*-
import json
import logging
from odoo import http
from odoo.http import request

_logger = logging.getLogger(__name__)

class UbsMegaPosV2Controller(http.Controller):

    def _check_v2_access(self):
        # Is logged in Odoo?
        if request.env.user.id and request.env.user.id != request.env.ref('base.public_user').id:
            return True
        # Or has valid Fast-Pass PIN assigned in session?
        if request.session.get('ubs_pos_user_id'):
            return True
        return False

    # ─────────────────────────────────────────────────────────────────────────
    # PÁGINA PRINCIPAL — SPA Shell (V2)
    # ─────────────────────────────────────────────────────────────────────────
    @http.route('/mega_pos_v2/ui/<int:config_id>', auth='public', type='http', methods=['GET'])
    def mega_pos_v2_interface(self, config_id, **kwargs):
        """Sirve la SPA del UBS MEGA POS V2."""
        if not self._check_v2_access():
            return request.redirect('/pos/v2/terminal')

        config = request.env['pos.config'].sudo().browse(config_id)
        if not config.exists():
            return request.not_found()

        session = request.env['pos.session'].sudo().search([
            ('config_id', '=', config_id),
            ('state', 'in', ['opening_control', 'opened']),
        ], limit=1)

        if not session:
            try:
                # Use sudo to allow public/terminal users to create the session if needed
                fallback_user_id = request.env.user.id if request.env.user.id != request.env.ref('base.public_user').id else 1
                session = request.env['pos.session'].sudo().create({
                    'config_id': config_id,
                    'user_id': fallback_user_id,
                })
            except Exception as e:
                _logger.warning('UBS MEGA POS V2: No se pudo auto-crear sesión: %s', e)
                return request.render('ubs_mega_pos_v2.no_session_v2', {
                    'config': config,
                    'config_id': config_id,
                })

        try:
            session_info = request.env['ir.http'].sudo().session_info()
        except Exception:
            session_info = {}

        return request.render('ubs_mega_pos_v2.spa_index_v2', {
            'config_id': config_id,
            'session_id': session.id,
            'config_name': config.name,
            'session_info': session_info,
            'json': json,
            'debug': request.session.debug,
        })

    # ─────────────────────────────────────────────────────────────────────────
    # FAST LOGIN (V2)
    # ─────────────────────────────────────────────────────────────────────────
    @http.route('/mega_pos_v2/fast_login', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_fast_login(self, pin, config_id=None, **kwargs):
        if not request.env['pos.config'].sudo().search_count([('id', '=', config_id)]):
            return {'error': 'Punto de Venta no válido'}

        import hashlib
        pin_hash = hashlib.sha256(pin.encode('utf-8')).hexdigest()
        
        user = request.env['ubs.pos.v2.user'].sudo().search([('pin_code', '=', pin_hash)], limit=1)
        if not user:
            # Fallback en texto plano si no se está guardando con SHA256 (según implementación local)
            user = request.env['ubs.pos.v2.user'].sudo().search([('pin_code', '=', pin)], limit=1)

        if user:
            request.session['ubs_pos_user_id'] = user.id
            return {'success': True, 'redirect_url': f'/mega_pos_v2/ui/{config_id}'}
        return {'error': 'PIN inválido o usuario no encontrado.'}

    # ─────────────────────────────────────────────────────────────────────────
    # SYNC & VALIDATE & RPC (V2)
    # ─────────────────────────────────────────────────────────────────────────
    @http.route('/mega_pos_v2/sync', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_sync(self, session_id, **kwargs):
        if not self._check_v2_access():
            return {'error': 'Acceso 403: No autorizado', 'data': None}

        session = request.env['pos.session'].sudo().browse(session_id)
        if not session.exists() or session.state not in ('opening_control', 'opened'):
            return {'error': 'Sesión no encontrada o no abierta', 'data': None}
        try:
            data = session._ubs_get_session_data()
            return {'error': None, 'data': data}
        except Exception as e:
            return {'error': str(e), 'data': None}

    @http.route('/mega_pos_v2/validate_order', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_validate_order(self, session_id=None, order=None, **kwargs):
        if not self._check_v2_access():
            return {'error': 'Acceso 403: No autorizado', 'order_ids': []}

        session = request.env['pos.session'].sudo().browse(int(session_id))
        if session.state != 'opened':
            return {'error': f'Sesión está en estado "{session.state}".', 'order_ids': []}
        try:
            result = request.env['pos.order'].sudo().sync_from_ui([order])
            if isinstance(result, dict):
                pos_orders = result.get('pos.order', [])
                order_ids = [o['id'] if isinstance(o, dict) else o for o in pos_orders]
            elif isinstance(result, list):
                order_ids = [o['id'] if isinstance(o, dict) else o for o in result]
            else:
                order_ids = []
        except Exception as e:
            return {'error': str(e), 'order_ids': []}

        if order_ids:
            try:
                request.env['pos.order'].sudo().browse(order_ids)._post_process_mega_pos_loyalty()
            except Exception as e:
                _logger.error('MEGA POS V2 post-process error: %s', e)

        if order_ids and order.get('to_invoice'):
            orders = request.env['pos.order'].sudo().browse(order_ids)
            for ord in orders:
                if ord.state in ('paid', 'done') and not ord.account_move:
                    try:
                        ord.action_pos_order_invoice()
                    except Exception as e:
                        _logger.error('MEGA POS V2 Error auto-factura: %s', e)
        return {'error': None, 'order_ids': order_ids}

    @http.route('/mega_pos_v2/rpc', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_rpc(self, session_id, method, params=None, **kwargs):
        if not self._check_v2_access():
            return {'error': 'Acceso 403: No autorizado'}

        session = request.env['pos.session'].sudo().browse(session_id)
        if not session.exists() or session.state not in ('opening_control', 'opened', 'closing_control'):
            return {'error': 'Sesión no encontrada'}
        if not method.startswith('ubs_'):
            return {'error': 'Método no autorizado'}
        try:
            func = getattr(session, method)
            if isinstance(params, dict) and 'session_id' in params:
                params = {k: v for k, v in params.items() if k != 'session_id'}
            result = func(**(params or {}))
            return {'error': None, 'data': result}
        except Exception as e:
            return {'error': str(e)}

    # Resto de endpoints básicos
    @http.route('/mega_pos_v2/customer_debt_details', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_customer_debt(self, partner_id, **kwargs):
        if not self._check_v2_access(): return {'error': '403', 'data': None}
        try:
            partner = request.env['res.partner'].sudo().browse(partner_id)
            return {'error': None, 'data': partner.ubs_get_debt_breakdown() if partner.exists() else []}
        except Exception as e: return {'error': str(e), 'data': None}

    @http.route('/mega_pos_v2/portal_orders', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_portal_orders(self, session_id, **kwargs):
        if not self._check_v2_access(): return {'error': '403', 'data': []}
        try:
            return {'error': None, 'data': request.env['pos.session'].sudo().browse(session_id).ubs_get_portal_orders().get('orders', [])}
        except Exception as e: return {'error': str(e), 'data': []}

    @http.route('/mega_pos_v2/create_partner', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_create_partner(self, session_id, vals, **kwargs):
        if not self._check_v2_access(): return {'error': '403'}
        try:
            return {'error': None, 'data': request.env['pos.session'].sudo().browse(session_id).ubs_create_partner(vals)}
        except Exception as e: return {'error': str(e)}

    @http.route('/mega_pos_v2/open_session', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_open_sys(self, session_id, opening_balance=0.0, opening_balance_sec=0.0, opening_balance_third=0.0, **kwargs):
        if not self._check_v2_access(): return {'error': '403'}
        try:
            res = request.env['pos.session'].sudo().browse(session_id).ubs_open_session(opening_balance, opening_balance_sec, opening_balance_third)
            return {'error': res.get('error'), 'data': res}
        except Exception as e: return {'error': str(e)}

    @http.route('/mega_pos_v2/close_session', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_close_sys(self, session_id, closing_cash=0.0, notes='', **kwargs):
        if not self._check_v2_access(): return {'error': '403'}
        try:
            res = request.env['pos.session'].sudo().browse(session_id).ubs_close_session_details(closing_cash, notes)
            return {'error': res.get('error'), 'data': res}
        except Exception as e: return {'error': str(e)}

    @http.route('/mega_pos_v2/closing_data', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_closing_data(self, session_id, **kwargs):
        if not self._check_v2_access(): return {'error': '403'}
        try:
            return {'error': None, 'data': request.env['pos.session'].sudo().browse(session_id).ubs_get_closing_data()}
        except Exception as e: return {'error': str(e)}

    @http.route('/mega_pos_v2/verify_pin', auth='public', type='json', methods=['POST'])
    def mega_pos_v2_verify_pin_sys(self, user_id, pin, **kwargs):
        if not self._check_v2_access(): return {'error': '403'}
        try:
            res = request.env['pos.session'].sudo().ubs_verify_pin(user_id, pin)
            return {'error': res.get('error'), 'data': res}
        except Exception as e: return {'error': str(e)}

    @http.route('/mega_pos_v2/manifest.webmanifest', type='http', auth='public', methods=['GET'], readonly=True)
    def mega_pos_v2_manifest(self):
        manifest = {
            'name': 'UBS MEGA POS V2',
            'short_name': 'MEGA POS V2',
            'scope': '/mega_pos_v2/',
            'start_url': '/mega_pos_v2/ui/',
            'display': 'standalone',
            'background_color': '#030712',
            'theme_color': '#4f46e5',
            'prefer_related_applications': False,
            'icons': [{'src': '/web/static/img/odoo-icon-192x192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any maskable'}],
        }
        return request.make_json_response(manifest, {'Content-Type': 'application/manifest+json'})
