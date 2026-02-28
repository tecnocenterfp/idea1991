# -*- coding: utf-8 -*-
import json
import logging
from odoo import http
from odoo.http import request
from odoo.addons.web.controllers.home import Home

_logger = logging.getLogger(__name__)


class UbsPosInterfaceController(http.Controller):

    @http.route(
        '/pos/ui_interface/<int:config_id>',
        auth='user',
        type='http',
        methods=['GET'],
    )
    def pos_interface(self, config_id, **kwargs):
        """Sirve la SPA del POS Interface. Verifica acceso al POS."""
        config = request.env['pos.config'].sudo().browse(config_id)
        if not config.exists():
            return request.not_found()

        # Find open session for this config
        session = request.env['pos.session'].sudo().search([
            ('config_id', '=', config_id),
            ('state', 'in', ['opening_control', 'opened']),
        ], limit=1)

        if not session:
            # Try auto-creating a new session in opening_control state
            try:
                session = request.env['pos.session'].sudo().create({
                    'config_id': config_id,
                    'user_id': request.env.user.id,
                })
            except Exception as e:
                _logger.warning('UBS POS: Could not auto-create session: %s', e)
                return request.render('ubs_pos_interface.no_session', {
                    'config': config,
                    'config_id': config_id,
                })

        # Build session_info similarly to how the standard POS does it
        try:
            session_info = request.env['ir.http'].sudo().session_info()
        except Exception:
            session_info = {}

        return request.render('ubs_pos_interface.pos_interface_index', {
            'config_id': config_id,
            'session_id': session.id,
            'config_name': config.name,
            'session_info': session_info,
            'json': json,
            'debug': request.session.debug,
        })

    @http.route(
        '/pos/ui_interface/sync',
        auth='user',
        type='json',
        methods=['POST'],
    )
    def pos_interface_sync(self, session_id, **kwargs):
        """Returns all session data needed to boot the SPA."""
        session = request.env['pos.session'].browse(session_id)
        _logger.info('UBS POS Sync: session_id=%s, exists=%s, state=%s, user=%s', session_id, session.exists(), session.state, request.env.user.id)
        if not session.exists() or session.state not in ('opening_control', 'opened'):
            return {'error': 'Session not found or not open', 'data': None}
        try:
            data = session._ubs_get_session_data()
            return {'error': None, 'data': data}
        except Exception as e:
            _logger.error('UBS POS sync error: %s', e, exc_info=True)
            return {'error': str(e), 'data': None}

    @http.route(
        '/pos/ui_interface/validate_order',
        auth='user',
        type='json',
        methods=['POST'],
    )
    def pos_interface_validate_order(self, session_id, order_data, **kwargs):
        """
        Validates and creates a pos.order from the SPA data.
        order_data must follow the create_from_ui format.
        """
        session = request.env['pos.session'].browse(session_id)
        if not session.exists() or session.state != 'opened':
            return {'error': 'Session not found or not open', 'order_ids': []}

        _logger.info('UBS POS Inbound Order: %s', order_data)

        # 🟢 CRITICAL: Negative sale check (Server side backup)
        amount_total = order_data.get('amount_total', 0.0)
        if amount_total < -0.01 and not session.config_id.ubs_allow_negative_sale:
            _logger.error('UBS POS: Blocked negative sale %s for session %s', amount_total, session_id)
            return {'error': 'No se permiten ventas con monto total negativo (Validación Servidor).', 'order_ids': []}

        # Use sync_from_ui which returns {'pos.order': [ids], 'pos.payment': [ids]}
        result = request.env['pos.order'].sudo().sync_from_ui([order_data])
        # sync_from_ui returns a dict. Depending on the Odoo version, it might be a list of IDs or list of dicts.
        raw_order_ids = result.get('pos.order', [])
        order_ids = [o['id'] if isinstance(o, dict) else o for o in raw_order_ids]

        # --- FORCE INVOICE GENERATION ---
        if order_ids and order_data.get('to_invoice'):
            orders = request.env['pos.order'].sudo().browse(order_ids)
            for order in orders:
                # Standard Odoo logic: Order must be in 'paid' or 'done' state to be invoiced
                if order.state in ('paid', 'done') and not order.account_move:
                    try:
                        # Attempt to create the invoice move
                        order.action_pos_order_invoice()
                    except Exception as e:
                        _logger.error('UBS POS: Failed to auto-invoice order %s: %s', order.name, e)
                        # We don't block the order return, but the invoice won't exist.

        return {'error': None, 'order_ids': order_ids}

    @http.route(
        '/pos/ui_interface/rpc',
        auth='user',
        type='json',
        methods=['POST'],
    )
    def pos_interface_rpc(self, session_id, method, params=None, **kwargs):
        """Generic RPC caller for ubs_ session methods."""
        session = request.env['pos.session'].browse(session_id)
        _logger.info('UBS POS RPC: method=%s, session_id=%s, exists=%s, state=%s, user=%s', method, session_id, session.exists(), session.state, request.env.user.id)
        if not session.exists() or session.state not in ('opening_control', 'opened', 'closing_control'):
             # allow closing_control for final close step if needed
            return {'error': 'Session not found or not accessible'}
        
        if not method.startswith('ubs_'):
             return {'error': 'Unauthorized method'}

        try:
            func = getattr(session, method)
            # Clean params if session_id was passed in the dict
            if isinstance(params, dict) and 'session_id' in params:
                params = params.copy()
                del params['session_id']
                
            result = func(**(params or {}))
            return {'error': None, 'data': result}
        except Exception as e:
            _logger.error('UBS POS RPC error: %s', e, exc_info=True)
            return {'error': str(e)}

    @http.route('/pos/manifest.webmanifest', type='http', auth='public', methods=['GET'], readonly=True)
    def pos_webmanifest(self):
        """ Returns a WebManifest for the POS PWA """
        web_app_name = "UBS POS"
        manifest = {
            'name': web_app_name,
            'short_name': web_app_name,
            'scope': '/pos/ui_interface/',
            'start_url': '/pos/ui_interface/',
            'display': 'standalone',
            'background_color': '#030712', # Tailwind gray-950
            'theme_color': '#4f46e5', # Tailwind indigo-600
            'prefer_related_applications': False,
        }
        icon_sizes = ['192x192', '512x512']
        manifest['icons'] = [{
            'src': f'/web/static/img/odoo-icon-{size}.png',
            'sizes': size,
            'type': 'image/png',
            'purpose': 'any maskable'
        } for size in icon_sizes]

        return request.make_json_response(manifest, {
            'Content-Type': 'application/manifest+json'
        })

    # =========================================================================
    # EXTENSIÓN: CUPONES Y DISPONIBILIDAD MULTI-EMPRESA
    # =========================================================================

    @http.route('/ubs/pos/v1/validate_coupon', auth='user', type='json', methods=['POST'])
    def validate_coupon(self, code, current_partner_id=None, **kwargs):
        """Valida y retorna la información de un cupón de descuento."""
        try:
            coupon = request.env['ubs.pos.coupon'].sudo().search([('name', '=', code)], limit=1)
            
            if not coupon:
                return {'error': 'Cupón no encontrado o inválido.'}
            if not coupon.active:
                return {'error': 'El cupón está inactivo.'}
            if coupon.is_used:
                return {'error': 'El cupón ya fue utilizado.'}
                
            # Validar si el cupón está asignado exclusivamente a otro cliente
            if coupon.partner_id:
                if not current_partner_id:
                    return {'error': f'Este cupón es exclusivo para el cliente: {coupon.partner_id.name}.'}
                if coupon.partner_id.id != current_partner_id:
                    return {'error': 'El cupón pertenece a otro cliente.'}
                
            return {
                'success': True,
                'data': {
                    'id': coupon.id,
                    'name': coupon.name,
                    'discount_percentage': coupon.discount_percentage,
                    'discount_fixed': coupon.discount_fixed,
                }
            }
        except Exception as e:
            _logger.error('UBS POS Coupon Validate Error: %s', e, exc_info=True)
            return {'error': str(e)}

    @http.route('/ubs/pos/v1/customer_coupons', auth='user', type='json', methods=['POST'])
    def get_customer_coupons(self, partner_id, **kwargs):
        """Retorna los cupones activos y no usados de un cliente específico, y los globales."""
        try:
            domain = [
                ('active', '=', True),
                ('is_used', '=', False),
                '|', ('partner_id', '=', partner_id), ('partner_id', '=', False)
            ]
            coupons = request.env['ubs.pos.coupon'].sudo().search_read(
                domain, 
                ['id', 'name', 'discount_percentage', 'discount_fixed', 'partner_id']
            )

            current_points = 0.0
            if partner_id:
                partner = request.env['res.partner'].sudo().browse(partner_id)
                if partner.exists():
                    current_points = partner.ubs_loyalty_points

            return {'success': True, 'data': coupons, 'current_points': current_points}
        except Exception as e:
            _logger.error('UBS POS Customer Coupons Error: %s', e, exc_info=True)
            return {'error': str(e)}

    @http.route('/ubs/pos/v1/stock_availability', auth='user', type='json', methods=['POST'])
    def get_stock_availability(self, product_id, **kwargs):
        """Retorna la disponibilidad del producto agrupada por empresa."""
        try:
            product = request.env['product.product'].sudo().browse(product_id)
            if not product.exists():
                return {'error': 'Producto no encontrado en el sistema.'}

            # Consultar quants en ubicaciones internas
            domain = [
                ('product_id', '=', product_id),
                ('location_id.usage', '=', 'internal')
            ]
            quants = request.env['stock.quant'].sudo().search(domain)
            
            companies = {}
            for quant in quants:
                comp = quant.company_id
                c_id = comp.id or 0
                c_name = comp.name or 'Consolidado General'
                
                if c_id not in companies:
                    companies[c_id] = {'name': c_name, 'qty': 0.0}
                
                companies[c_id]['qty'] += quant.quantity

            result = list(companies.values())
            # Ordenar para que aparezca primero la ubicación de mayor stock
            result.sort(key=lambda x: x['qty'], reverse=True)
            
            return {'success': True, 'data': result}
        except Exception as e:
            _logger.error('UBS POS Stock Availability Error: %s', e, exc_info=True)
            return {'error': str(e)}
