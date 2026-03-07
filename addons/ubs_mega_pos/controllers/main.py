# -*- coding: utf-8 -*-
import json
import logging
from odoo import http
from odoo.http import request

_logger = logging.getLogger(__name__)


class UbsMegaPosController(http.Controller):

    # ─────────────────────────────────────────────────────────────────────────
    # PÁGINA PRINCIPAL — SPA Shell
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/ui/<int:config_id>', auth='user', type='http', methods=['GET'])
    def mega_pos_interface(self, config_id, **kwargs):
        """Sirve la SPA del UBS MEGA POS."""
        config = request.env['pos.config'].sudo().browse(config_id)
        if not config.exists():
            return request.not_found()

        session = request.env['pos.session'].sudo().search([
            ('config_id', '=', config_id),
            ('state', 'in', ['opening_control', 'opened']),
        ], limit=1)

        if not session:
            try:
                session = request.env['pos.session'].sudo().create({
                    'config_id': config_id,
                    'user_id': request.env.user.id,
                })
            except Exception as e:
                _logger.warning('UBS MEGA POS: No se pudo auto-crear sesión: %s', e)
                return request.render('ubs_mega_pos.no_session', {
                    'config': config,
                    'config_id': config_id,
                })

        try:
            session_info = request.env['ir.http'].sudo().session_info()
        except Exception:
            session_info = {}

        return request.render('ubs_mega_pos.spa_index', {
            'config_id': config_id,
            'session_id': session.id,
            'config_name': config.name,
            'session_info': session_info,
            'json': json,
            'debug': request.session.debug,
        })

    # ─────────────────────────────────────────────────────────────────────────
    # SYNC — Carga inicial de datos
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/sync', auth='user', type='json', methods=['POST'])
    def mega_pos_sync(self, session_id, **kwargs):
        """Retorna todo el payload de datos de sesión."""
        session = request.env['pos.session'].browse(session_id)
        _logger.info('MEGA POS Sync: session_id=%s, state=%s', session_id, session.state if session.exists() else 'N/A')
        if not session.exists() or session.state not in ('opening_control', 'opened'):
            return {'error': 'Sesión no encontrada o no abierta', 'data': None}
        try:
            data = session._ubs_get_session_data()
            return {'error': None, 'data': data}
        except Exception as e:
            _logger.error('MEGA POS sync error: %s', e, exc_info=True)
            return {'error': str(e), 'data': None}

    # ─────────────────────────────────────────────────────────────────────────
    # VALIDATE ORDER
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/validate_order', auth='user', type='json', methods=['POST'])
    def mega_pos_validate_order(self, session_id=None, order=None, **kwargs):
        """Valida y crea un pos.order en Odoo 19."""
        if not session_id:
            _logger.error('MEGA POS validate_order: session_id no recibido')
            return {'error': 'session_id requerido', 'order_ids': []}

        session = request.env['pos.session'].sudo().browse(int(session_id))
        if not session.exists():
            return {'error': f'Sesión {session_id} no encontrada.', 'order_ids': []}
        if session.state != 'opened':
            return {'error': f'Sesión está en estado "{session.state}", debe estar "opened".', 'order_ids': []}

        _logger.info('MEGA POS Inbound Order: session=%s state=%s uuid=%s', session_id, session.state, order.get('uuid', 'N/A'))

        amount_total = order.get('amount_total', 0.0)
        # Bypassed negative sale block to allow refunds (Devoluciones)
        # if amount_total < -0.01 and not session.config_id.ubs_allow_negative_sale:
        #     return {'error': 'No se permiten ventas con monto total negativo.', 'order_ids': []}

        try:
            result = request.env['pos.order'].sudo().sync_from_ui([order])
            # Odoo 19: sync_from_ui retorna un dict via read_pos_data
            # Extraer order_ids del resultado
            if isinstance(result, dict):
                pos_orders = result.get('pos.order', [])
                order_ids = [o['id'] if isinstance(o, dict) else o for o in pos_orders]
            elif isinstance(result, list):
                order_ids = [o['id'] if isinstance(o, dict) else o for o in result]
            else:
                order_ids = []
            _logger.info('MEGA POS Order created: %s', order_ids)
        except Exception as e:
            _logger.error('MEGA POS sync_from_ui error: %s', e, exc_info=True)
            return {'error': f'Error al registrar la venta: {str(e)}', 'order_ids': []}

        if order_ids:
            try:
                request.env['pos.order'].sudo().browse(order_ids)._post_process_mega_pos_loyalty()
            except Exception as e:
                _logger.error('MEGA POS post-process error: %s', e)

        if order_ids and order.get('to_invoice'):
            orders = request.env['pos.order'].sudo().browse(order_ids)
            for ord in orders:
                if ord.state in ('paid', 'done') and not ord.account_move:
                    try:
                        ord.action_pos_order_invoice()
                    except Exception as e:
                        _logger.error('MEGA POS: No se pudo auto-facturar orden %s: %s', ord.name, e)

        return {'error': None, 'order_ids': order_ids}

    # ─────────────────────────────────────────────────────────────────────────
    # RPC GENÉRICO — Llama cualquier método ubs_* en la sesión
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/rpc', auth='user', type='json', methods=['POST'])
    def mega_pos_rpc(self, session_id, method, params=None, **kwargs):
        """Puente RPC genérico para métodos ubs_* de la sesión."""
        session = request.env['pos.session'].browse(session_id)
        _logger.info('MEGA POS RPC: method=%s, session_id=%s', method, session_id)

        if not session.exists() or session.state not in ('opening_control', 'opened', 'closing_control'):
            return {'error': 'Sesión no encontrada o no accesible'}

        if not method.startswith('ubs_'):
            return {'error': 'Método no autorizado'}

        try:
            func = getattr(session, method)
            if isinstance(params, dict) and 'session_id' in params:
                params = {k: v for k, v in params.items() if k != 'session_id'}
            result = func(**(params or {}))
            return {'error': None, 'data': result}
        except Exception as e:
            _logger.error('MEGA POS RPC error: %s', e, exc_info=True)
            return {'error': str(e)}

    # ─────────────────────────────────────────────────────────────────────────
    # CUPONES
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/validate_coupon', auth='user', type='json', methods=['POST'])
    def validate_coupon(self, code, current_partner_id=None, **kwargs):
        try:
            coupon = request.env['ubs.mega.coupon'].sudo().search([('name', '=', code)], limit=1)
            if not coupon:
                return {'error': 'Cupón no encontrado o inválido.'}
            if not coupon.active:
                return {'error': 'El cupón está inactivo.'}
            if coupon.is_used:
                return {'error': 'El cupón ya fue utilizado.'}
            if coupon.partner_id:
                if not current_partner_id:
                    return {'error': f'Este cupón es exclusivo para: {coupon.partner_id.name}.'}
                if coupon.partner_id.id != current_partner_id:
                    return {'error': 'El cupón pertenece a otro cliente.'}
            return {
                'success': True,
                'data': {
                    'id': coupon.id,
                    'name': coupon.name,
                    'discount_percentage': coupon.discount_percentage,
                    'discount_fixed': coupon.discount_fixed,
                },
            }
        except Exception as e:
            return {'error': str(e)}

    @http.route('/mega_pos/customer_coupons', auth='user', type='json', methods=['POST'])
    def get_customer_coupons(self, partner_id, **kwargs):
        try:
            domain = [
                ('active', '=', True),
                ('is_used', '=', False),
                '|', ('partner_id', '=', partner_id), ('partner_id', '=', False),
            ]
            coupons = request.env['ubs.mega.coupon'].sudo().search_read(
                domain, ['id', 'name', 'discount_percentage', 'discount_fixed', 'partner_id'],
            )
            current_points = 0.0
            if partner_id:
                partner = request.env['res.partner'].sudo().browse(partner_id)
                if partner.exists():
                    current_points = partner.ubs_loyalty_points
            return {'success': True, 'data': coupons, 'current_points': current_points}
        except Exception as e:
            return {'error': str(e)}

    # ─────────────────────────────────────────────────────────────────────────
    # DESGLOSE DE DEUDA DE CLIENTE
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/customer_debt_details', auth='user', type='json', methods=['POST'])
    def mega_pos_customer_debt(self, partner_id, **kwargs):
        """Retorna el desglose de deuda por empresa del cliente."""
        try:
            partner = request.env['res.partner'].sudo().browse(partner_id)
            if not partner.exists():
                return {'error': 'Cliente no encontrado.'}
            data = partner.ubs_get_debt_breakdown()
            return {'error': None, 'data': data}
        except Exception as e:
            _logger.error('MEGA POS customer debt error: %s', e, exc_info=True)
            return {'error': str(e), 'data': None}

    # ─────────────────────────────────────────────────────────────────────────
    # REEMBOLSOS Y PEDIDOS DEL PORTAL
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/orders_for_refund', auth='user', type='json', methods=['POST'])
    def mega_pos_orders_refund(self, session_id, query='', **kwargs):
        session = request.env['pos.session'].browse(session_id)
        if not session.exists():
            return {'error': 'Sesión no encontrada', 'data': []}
        try:
            data = session.ubs_get_orders_for_refund(query)
            return {'error': None, 'data': data}
        except Exception as e:
            return {'error': str(e), 'data': []}

    @http.route('/mega_pos/order_details', auth='user', type='json', methods=['POST'])
    def mega_pos_order_details(self, order_id, **kwargs):
        try:
            # Usamos un objeto ficticio o el entorno para llamar a la lógica si está en session
            # O mejor, llamamos directamente a la lógica de pos.session si es un método de clase o bypass
            session = request.env['pos.session'].sudo().search([], limit=1) # Fallback para acceder al método
            data = session.ubs_get_order_details(order_id)
            return {'error': None, 'data': data}
        except Exception as e:
            return {'error': str(e), 'data': None}

    @http.route('/mega_pos/portal_orders', auth='user', type='json', methods=['POST'])
    def mega_pos_portal_orders(self, session_id, **kwargs):
        session = request.env['pos.session'].browse(session_id)
        if not session.exists():
            return {'error': 'Sesión no encontrada', 'data': []}
        try:
            res = session.ubs_get_portal_orders()
            return {'error': None, 'data': res.get('orders', [])}
        except Exception as e:
            return {'error': str(e), 'data': []}

    # ─────────────────────────────────────────────────────────────────────────
    # PRODUCTO INFO
    # ─────────────────────────────────────────────────────────────────────────

    # ─────────────────────────────────────────────────────────────────────────
    # STOCK MULTI-EMPRESA
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/stock_availability', auth='user', type='json', methods=['POST'])
    def get_stock_availability(self, product_id, **kwargs):
        try:
            product = request.env['product.product'].sudo().browse(product_id)
            if not product.exists():
                return {'error': 'Producto no encontrado.'}
            quants = request.env['stock.quant'].sudo().search([
                ('product_id', '=', product_id),
                ('location_id.usage', '=', 'internal'),
            ])
            companies = {}
            for quant in quants:
                c_id = quant.company_id.id or 0
                if c_id not in companies:
                    companies[c_id] = {'name': quant.company_id.name or 'General', 'qty': 0.0}
                companies[c_id]['qty'] += quant.quantity
            result = sorted(companies.values(), key=lambda x: x['qty'], reverse=True)
            return {'success': True, 'data': result}
        except Exception as e:
            return {'error': str(e)}

    # ─────────────────────────────────────────────────────────────────────────
    # SESIÓN Y CLIENTES (Directos)
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/create_partner', auth='user', type='json', methods=['POST'])
    def mega_pos_create_partner(self, session_id, vals, **kwargs):
        session = request.env['pos.session'].browse(session_id)
        if not session.exists():
            return {'error': 'Sesión no válida'}
        try:
            data = session.ubs_create_partner(vals)
            return {'error': None, 'data': data}
        except Exception as e:
            return {'error': str(e)}

    @http.route('/mega_pos/open_session', auth='user', type='json', methods=['POST'])
    def mega_pos_open_sys(self, session_id, opening_balance=0.0, opening_balance_sec=0.0, opening_balance_third=0.0, **kwargs):
        session = request.env['pos.session'].browse(session_id)
        try:
            res = session.ubs_open_session(opening_balance, opening_balance_sec, opening_balance_third)
            return {'error': res.get('error'), 'data': res}
        except Exception as e:
            return {'error': str(e)}

    @http.route('/mega_pos/close_session', auth='user', type='json', methods=['POST'])
    def mega_pos_close_sys(self, session_id, closing_cash=0.0, notes='', **kwargs):
        session = request.env['pos.session'].browse(session_id)
        try:
            res = session.ubs_close_session_details(closing_cash, notes)
            return {'error': res.get('error'), 'data': res}
        except Exception as e:
            return {'error': str(e)}

    @http.route('/mega_pos/closing_data', auth='user', type='json', methods=['POST'])
    def mega_pos_closing_data(self, session_id, **kwargs):
        session = request.env['pos.session'].browse(session_id)
        if not session.exists():
            return {'error': 'Sesión no válida'}
        try:
            data = session.ubs_get_closing_data()
            return {'error': None, 'data': data}
        except Exception as e:
            return {'error': str(e)}

    @http.route('/mega_pos/verify_pin', auth='user', type='json', methods=['POST'])
    def mega_pos_verify_pin_sys(self, user_id, pin, **kwargs):
        try:
            res = request.env['pos.session'].sudo().ubs_verify_pin(user_id, pin)
            return {'error': res.get('error'), 'data': res}
        except Exception as e:
            return {'error': str(e)}

    # ─────────────────────────────────────────────────────────────────────────
    # PWA MANIFEST
    # ─────────────────────────────────────────────────────────────────────────

    @http.route('/mega_pos/manifest.webmanifest', type='http', auth='public', methods=['GET'], readonly=True)
    def mega_pos_manifest(self):
        manifest = {
            'name': 'UBS MEGA POS',
            'short_name': 'MEGA POS',
            'scope': '/mega_pos/',
            'start_url': '/mega_pos/ui/',
            'display': 'standalone',
            'background_color': '#030712',
            'theme_color': '#4f46e5',
            'prefer_related_applications': False,
            'icons': [
                {'src': '/web/static/img/odoo-icon-192x192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any maskable'},
                {'src': '/web/static/img/odoo-icon-512x512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any maskable'},
            ],
        }
        return request.make_json_response(manifest, {'Content-Type': 'application/manifest+json'})
