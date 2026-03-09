# -*- coding: utf-8 -*-
from odoo import models, fields, api, _
from odoo.exceptions import UserError
import json
import logging
import requests
import hashlib

_logger = logging.getLogger(__name__)

class PosSession(models.Model):
    _inherit = 'pos.session'

    # --- Campos clonados de V1 para independencia total ---
    ubs_cash_balance_start_sec = fields.Float(
        string='Saldo Inicial en Moneda Secundaria',
        readonly=True,
    )
    ubs_cash_balance_start_third = fields.Float(
        string='Saldo Inicial en Tercera Moneda',
        readonly=True,
    )
    ubs_cash_balance_end_real_sec = fields.Float(
        string='Saldo Final Real en Moneda Secundaria',
        readonly=True,
    )
    ubs_cash_balance_end_real_third = fields.Float(
        string='Saldo Final Real en Tercera Moneda',
        readonly=True,
    )

    # ─────────────────────────────────────────────────────────────────────────
    # SYNC DATA — Payload completo desde Caché (V2)
    # ─────────────────────────────────────────────────────────────────────────

    def _ubs_get_session_data(self):
        """
        Versión V2: Retorna todo el payload de inicio del UBS MEGA POS.
        A diferencia de la V1, aquí NO usamos cálculos pesados en el loop.
        Todo viene pre-calculado desde ubs.pos.cache.
        """
        self.ensure_one()
        config = self.config_id
        company = config.company_id

        base_currency = config.currency_id or company.currency_id
        sec_currency = config.secondary_currency_id
        third_currency = config.third_currency_id
        secondary_rate = config.secondary_currency_rate if sec_currency else 1.0
        third_rate = config.third_currency_rate if third_currency else 1.0

        # Tasa nacional (para productos con paridad REF=$)
        nacional_third_rate = third_rate
        nacional_pl = self.env['product.pricelist'].sudo().search([
            ('name', 'ilike', 'nacional'), 
            ('company_id', 'in', [company.id, False])
        ], limit=1)
        
        if nacional_pl and third_currency:
            bcv_curr = self.env['res.currency'].sudo().search([('name', '=', 'BCV')], limit=1)
            target_third = bcv_curr if bcv_curr else third_currency
            nacional_third_rate = base_currency._convert(1.0, target_third, company, fields.Date.today())

        # --- Rol del usuario (V2: Desde ubs.pos.v2.user o Fallback) ---
        from odoo.http import request
        pos_user_id = request.session.get('ubs_pos_user_id') if request else None
        pos_user = self.env['ubs.pos.v2.user'].sudo().browse(pos_user_id) if pos_user_id else self.env['ubs.pos.v2.user']
        
        pos_role = 'vendedor'
        pos_user_name = 'Sistema'
        
        if pos_user.exists():
            pos_role = pos_user.role
            pos_user_name = pos_user.name
        else:
            employee = self.env['hr.employee'].sudo().search([
                ('user_id', '=', self.env.uid)
            ], limit=1)
            if employee:
                pos_role = employee.ubs_pos_role or 'vendedor'
                pos_user_name = employee.name
            elif self.env.user.has_group('point_of_sale.group_pos_manager'):
                pos_role = 'cajero'
                pos_user_name = self.env.user.name

        # --- PRODUCTOS DESDE CACHÉ (V2) ---
        cache_records = self.env['ubs.pos.cache'].sudo().search([
            ('company_id', '=', company.id)
        ])
        
        products = []
        multi_stock = {}
        
        for c in cache_records:
            p = c.product_id
            if not p.available_in_pos:
                continue
                
            p_data = {
                'id': p.id,
                'name': p.name,
                'lst_price': c.price_ref,
                'price_usd': c.price_usd,
                'price_bs': c.price_bs,
                'standard_price': p.standard_price,
                'uom_id': p.uom_id.id,
                'pos_categ_ids': p.pos_categ_ids.ids,
                'taxes_id': p.taxes_id.ids,
                'write_date': p.write_date,
                'description_sale': p.description_sale,
                'barcode': p.barcode,
                'qty_available': c.stock_qty,
                'type': p.type,
                'product_tmpl_id': p.product_tmpl_id.id,
                'is_nacional_price': (c.origin_type == 'nacional'),
                'price_tiers': json.loads(c.price_tiers_json_full or '[]'),
            }
            products.append(p_data)
            
            # Stock multi-empresa
            if c.stock_qty > 0:
                multi_stock.setdefault(p.id, []).append({
                    'company': company.name,
                    'qty': c.stock_qty,
                    'is_local': True
                })

        # Cargar stock de OTRAS empresas al mapa multi_stock
        other_cache = self.env['ubs.pos.cache'].sudo().search([
            ('company_id', '!=', company.id),
            ('stock_qty', '>', 0)
        ])
        for oc in other_cache:
            if oc.product_id.id in [p['id'] for p in products]:
                multi_stock.setdefault(oc.product_id.id, []).append({
                    'company': oc.company_id.name,
                    'qty': oc.stock_qty,
                    'is_local': False
                })

        # --- Métodos de pago ---
        payment_methods = []
        for pm in config.payment_method_ids:
            pm_currency = pm.journal_id.currency_id or pm.company_id.currency_id
            payment_methods.append({
                'id': pm.id,
                'name': pm.name,
                'currency_id': pm_currency.id,
                'currency_name': pm_currency.name,
                'currency_symbol': pm_currency.symbol,
                'ubs_require_reference': getattr(pm, 'ubs_require_reference', False),
                'ubs_is_credit': getattr(pm, 'ubs_is_credit', False),
                'ubs_is_courtesy': getattr(pm, 'ubs_is_courtesy', False),
                'is_secondary_currency': bool(sec_currency and pm_currency.id == sec_currency.id),
            })

        # --- Socios ---
        partners = self.env['res.partner'].sudo().search_read(
            [],
            fields=[
                'id', 'name', 'barcode', 'email', 'phone',
                'property_product_pricelist', 'credit', 'credit_limit',
                'universal_id_type', 'universal_id_number', 'ubs_loyalty_points',
                'ubs_total_debt',
            ],
        )

        # --- Impuestos ---
        taxes = self.env['account.tax'].sudo().search_read(
            [('company_id', 'in', [company.id, False])],
            fields=['id', 'name', 'amount', 'amount_type', 'price_include', 'include_base_amount'],
        )

        # --- Datos de caja (V2) ---
        cash_data = {
            'state': self.state,
            'default_opening_cash': config.default_cash or 0.0,
            'cash_control_enabled': False,  # Forzamos no solicitar Cash Control para salto directo
        }

        return {
            'session': {
                'id': self.id,
                'name': self.name,
                'state': self.state,
                'pos_role': pos_role,
                'pos_user_name': pos_user_name,
            },
            'config': {
                'id': config.id,
                'name': config.name,
                'company_name': company.name,
                'currency_id': int(base_currency.id),
                'currency_symbol': base_currency.symbol,
                'currency_decimal_places': base_currency.decimal_places,
                'secondary_currency_id': int(sec_currency.id) if sec_currency else False,
                'secondary_currency_name': sec_currency.name if sec_currency else False,
                'secondary_currency_symbol': sec_currency.symbol if sec_currency else False,
                'secondary_rate': secondary_rate,
                'third_currency_id': int(third_currency.id) if third_currency else False,
                'third_currency_name': third_currency.name if third_currency else False,
                'third_currency_symbol': third_currency.symbol if third_currency else False,
                'third_rate': third_rate,
                'nacional_third_rate': nacional_third_rate,
                'iface_tax_included': config.iface_tax_included,
                'ubs_is_v2': True,
                # Security passwords injection
                'ubs_protect_deletion': config.ubs_protect_deletion,
                'ubs_delete_password': config.ubs_delete_password,
                'ubs_discount_password': config.ubs_discount_password,
                'ubs_price_password': config.ubs_price_password,
                'ubs_refund_password': getattr(config, 'ubs_refund_password', False),
                'ubs_credit_password': getattr(config, 'ubs_credit_password', False),
                'ubs_courtesy_password': getattr(config, 'ubs_courtesy_password', False),
            },
            'products': products,
            'multi_company_stock': multi_stock,
            'payment_methods': payment_methods,
            'partners': partners,
            'taxes': taxes,
            'cash_data': cash_data,
        }

    def ubs_get_partner_info(self, partner_id):
        """Retorna información detallada de un socio."""
        partner = self.env['res.partner'].sudo().browse(partner_id)
        if not partner.exists():
            return {'error': 'Socio no encontrado'}
        return {
            'id': partner.id,
            'name': partner.name,
            'barcode': partner.barcode,
            'email': partner.email,
            'phone': partner.phone,
            'property_product_pricelist': partner.property_product_pricelist.id,
            'credit': partner.credit,
            'credit_limit': partner.credit_limit,
            'universal_id_type': partner.universal_id_type,
            'universal_id_number': partner.universal_id_number,
            'ubs_loyalty_points': partner.ubs_loyalty_points,
            'ubs_total_debt': partner.ubs_total_debt,
        }

    # ─────────────────────────────────────────────────────────────────────────
    # MÉTODOS DE CONTROL DE CAJA (Portados de V1)
    # ─────────────────────────────────────────────────────────────────────────

    def ubs_get_cash_control_data(self):
        self.ensure_one()
        user_domain = [('company_id', 'in', [self.company_id.id, False])]
        users = self.env['res.users'].sudo().search_read(user_domain, ['id', 'name'])
        default_cash = getattr(self.config_id, 'default_cash', 0.0)

        return {
            'users': users,
            'state': self.state,
            'default_opening_cash': default_cash,
            'cash_control_enabled': self.config_id.cash_control,
            'current_user_id': self.env.user.id,
        }

    def ubs_open_session(self, opening_balance=0.0, opening_balance_sec=0.0, opening_balance_third=0.0):
        self.ensure_one()
        if self.state != 'opening_control':
            return {'error': 'La sesión no está en control de apertura.'}
        try:
            self.action_pos_session_open()
            self.write({
                'cash_register_balance_start': opening_balance,
                'ubs_cash_balance_start_sec': opening_balance_sec,
                'ubs_cash_balance_start_third': opening_balance_third,
            })
            return {'success': True, 'state': self.state}
        except Exception as e:
            return {'error': str(e)}

    def ubs_cash_move(self, amount, reason, move_type):
        self.ensure_one()
        if self.state != 'opened':
            return {'error': 'La sesión debe estar abierta.'}
        try:
            self.try_cash_in_out(move_type, abs(amount), reason, False, {})
            return {'success': True}
        except Exception as e:
            return {'error': str(e)}

    def ubs_get_closing_data(self):
        self.ensure_one()
        config = self.config_id
        company = config.company_id
        sec_currency = config.secondary_currency_id
        third_currency = config.third_currency_id
        sec_rate = config.secondary_currency_rate if sec_currency else 1.0
        third_rate = config.third_currency_rate if third_currency else 1.0

        payments_data = self.env['pos.payment'].read_group(
            [('session_id', '=', self.id)],
            ['payment_method_id', 'amount'],
            ['payment_method_id'],
        )
        payments_summary = []
        expected_cash_base = self.cash_register_balance_start or 0.0
        expected_cash_sec = self.ubs_cash_balance_start_sec or 0.0
        expected_cash_third = self.ubs_cash_balance_start_third or 0.0
        credit_sales = 0.0

        for p in payments_data:
            method = self.env['pos.payment.method'].browse(p['payment_method_id'][0])
            pm_currency = method.journal_id.currency_id or company.currency_id
            
            is_sec = sec_currency and pm_currency.id == sec_currency.id
            is_third = third_currency and pm_currency.id == third_currency.id
            
            base_amt = p['amount']
            physical_amt = base_amt
            if is_sec: physical_amt = base_amt * sec_rate
            elif is_third: physical_amt = base_amt * third_rate

            payments_summary.append({
                'method_name': method.name,
                'amount': physical_amt,
                'currency_symbol': pm_currency.symbol,
            })
            
            if getattr(method, 'ubs_is_credit', False):
                credit_sales += base_amt
            elif 'efectivo' in method.name.lower() or 'cash' in method.name.lower():
                if is_sec: expected_cash_sec += physical_amt
                elif is_third: expected_cash_third += physical_amt
                else: expected_cash_base += physical_amt

        # Totales de venta por moneda (sumatoria de órdenes)
        orders = self.env['pos.order'].search([('session_id', '=', self.id)])
        total_sales_base = sum(orders.mapped('amount_total'))
        total_sales_sec = total_sales_base * sec_rate if sec_currency else 0.0
        total_sales_third = total_sales_base * third_rate if third_currency else 0.0

        return {
            'payments': payments_summary,
            'orders_count': self.order_count,
            'expected_cash_base': expected_cash_base,
            'expected_cash_sec': expected_cash_sec,
            'expected_cash_third': expected_cash_third,
            'credit_sales': credit_sales,
            'total_sales_base': total_sales_base,
            'total_sales_sec': total_sales_sec,
            'total_sales_third': total_sales_third,
            'base_symbol': config.ubs_ptype_base_label or 'REF',
            'sec_symbol': config.ubs_ptype_sec_label or 'USD',
            'third_symbol': config.ubs_ptype_third_label or 'BS',
        }


    def ubs_close_session_details(self, closing_cash=0.0, notes='', closing_cash_secondary=0.0, closing_cash_third=0.0):
        self.ensure_one()
        try:
            self.write({
                'cash_register_balance_end_real': closing_cash,
                'ubs_cash_balance_end_real_sec': closing_cash_secondary,
                'ubs_cash_balance_end_real_third': closing_cash_third,
            })
            # WhatsApp Summary (V2 specific addition)
            url = self.ubs_get_whatsapp_url()
            self.ubs_send_whatsapp_summary()
            
            self.action_pos_session_closing_control()
            if self.state != 'closed':
                self._validate_session()
            return {'success': True, 'state': self.state, 'whatsapp_url': url}
        except Exception as e:
            return {'error': str(e)}

    # ─────────────────────────────────────────────────────────────────────────
    # MÉTODOS RPC — V2 (Caché Optimizados)
    # ─────────────────────────────────────────────────────────────────────────

    def ubs_get_product_info_v2(self, product_id, pricelist_id=None, qty=1.0):
        """Retorna info del producto desde caché."""
        self.ensure_one()
        cache = self.env['ubs.pos.cache'].sudo().search([
            ('product_id', '=', product_id),
            ('company_id', '=', self.company_id.id)
        ], limit=1)
        
        if not cache:
            # Fallback a re-cálculo si no existe en caché
            p_obj = self.env['product.product'].browse(product_id)
            self.env['ubs.pos.cache']._recompute_product(p_obj, self.company_id)
            cache = self.env['ubs.pos.cache'].sudo().search([
                ('product_id', '=', product_id),
                ('company_id', '=', self.company_id.id)
            ], limit=1)

        other_stocks = self.env['ubs.pos.cache'].sudo().search([
            ('product_id', '=', product_id),
            ('company_id', '!=', self.company_id.id),
            ('stock_qty', '>', 0)
        ])
        
        stock_details = [{'company': self.company_id.name, 'qty': cache.stock_qty, 'is_current': True}]
        for os in other_stocks:
            stock_details.append({'company': os.company_id.name, 'qty': os.stock_qty, 'is_current': False})

        # Escalas desde caché (Zero-Logic V3)
        tiers = json.loads(cache.price_tiers_json_full or '[]')

        return {
            'id': product_id,
            'origin_type': cache.origin_type,
            'prices': {'ref': cache.price_ref, 'usd': cache.price_usd, 'bs': cache.price_bs},
            'local_stock': cache.stock_qty,
            'stock_details': stock_details,
            'price_tiers': tiers,
        }



    def ubs_get_stock_availability(self, product_id):
        """Consulta stock en todas las ubicaciones desde caché (V2)."""
        cache_recs = self.env['ubs.pos.cache'].sudo().search([
            ('product_id', '=', product_id)
        ])
        
        locations = []
        for c in cache_recs:
            locations.append({
                'company': c.company_id.name,
                'qty': c.stock_qty,
                'is_local': (c.company_id.id == self.company_id.id)
            })
            
        return {
            'product_id': product_id,
            'locations': locations
        }

    def ubs_validate_coupon(self, code, current_partner_id=None):
        """Valida un cupón de descuento."""
        coupon = self.env['ubs.mega.coupon'].sudo().search([
            ('name', '=', code),
            ('active', '=', True),
            ('is_used', '=', False)
        ], limit=1)
        
        if not coupon:
            raise UserError("Cupón no encontrado, expirado o ya utilizado.")
            
        if coupon.partner_id and current_partner_id and coupon.partner_id.id != current_partner_id:
            raise UserError("Este cupón es exclusivo para otro cliente.")
            
        return {
            'id': coupon.id,
            'name': coupon.name,
            'discount_percentage': coupon.discount_percentage,
            'discount_fixed': coupon.discount_fixed,
        }

    def ubs_get_customer_coupons(self, partner_id):
        """Retorna cupones disponibles para un cliente."""
        coupons = self.env['ubs.mega.coupon'].sudo().search([
            ('partner_id', '=', partner_id),
            ('active', '=', True),
            ('is_used', '=', False)
        ])
        partner = self.env['res.partner'].sudo().browse(partner_id)
        
        return {
            'points': partner.ubs_loyalty_points,
            'coupons': [{
                'id': c.id,
                'name': c.name,
                'discount_percentage': c.discount_percentage,
            } for c in coupons]
        }

    def ubs_create_partner(self, vals):
        """Crea un socio rápidamente desde el POS."""
        try:
            partner = self.env['res.partner'].sudo().create(vals)
            return {
                'id': partner.id,
                'name': partner.name,
                'universal_id_number': partner.universal_id_number,
            }
        except Exception as e:
            raise UserError(str(e))

    def ubs_get_portal_orders(self, params=None):
        """Pedidos del portal de preventa pendientes de procesar."""
        company_id = self.company_id.id
        orders = self.env['sale.order'].sudo().with_context(
            allowed_company_ids=[company_id], active_test=False
        ).search([
            ('origin', 'ilike', 'Portal%'),
            ('state', 'in', ['draft', 'sent']),
            ('company_id', '=', company_id),
        ], order='create_date desc', limit=40)

        result = []
        for o in orders:
            result.append({
                'id': o.id,
                'name': o.name,
                'partner_id': o.partner_id.id,
                'partner_name': o.partner_id.name,
                'date': o.create_date,
                'amount_total': o.amount_total,
                'lines': [{
                    'product_id': l.product_id.id,
                    'qty': l.product_uom_qty,
                    'price_unit': l.price_unit,
                } for l in o.order_line],
            })
        return {'success': True, 'orders': result}

    def ubs_delete_portal_order(self, order_id):
        """Elimina o cancela un pedido del portal una vez procesado."""
        order = self.env['sale.order'].sudo().browse(order_id)
        if order.exists() and 'Portal' in (order.origin or ''):
            order.action_cancel()
            return {'success': True}
        return {'error': 'Pedido no encontrado o no es del portal'}

    def ubs_get_whatsapp_url(self):
        """Genera la URL de WhatsApp para apertura manual en navegador."""
        self.ensure_one()
        config = self.config_id
        if not config.ubs_whatsapp_enabled or not config.ubs_whatsapp_phone:
            return False

        # Generar el mensaje (reusando la lógica de ubs_send_whatsapp_summary)
        data = self.ubs_get_closing_data()
        now = fields.Datetime.now()
        company_name = config.company_id.name or 'N/A'
        
        from odoo.http import request
        pos_user_id = request.session.get('ubs_pos_user_id') if request else None
        pos_user = self.env['ubs.pos.v2.user'].sudo().browse(pos_user_id) if pos_user_id else self.env['ubs.pos.v2.user']
        cashier_name = pos_user.name if pos_user.exists() else (self.user_id.name or 'N/A')

        msg = (
            f"🏦 *CIERRE DE CAJA — {company_name}*\n"
            f"━━━━━━━━━━━━━━━━━━━━━━━\n"
            f"👤 Cajero: {cashier_name}\n"
            f"📅 Fecha/Hora: {now.strftime('%d/%m/%Y %I:%M %p')}\n"
            f"📝 Nro. de Órdenes: {data.get('orders_count', 0)}\n"
            f"━━━━━━━━━━━━━━━━━━━━━━━\n"
            f"📈 Total Ventas {data.get('base_symbol', 'REF')}: {data.get('total_sales_base', 0):,.2f}\n"
            f"💵 Total Ventas {data.get('sec_symbol', 'USD')}: {data.get('total_sales_sec', 0):,.2f}\n"
            f"🇻🇪 Total Ventas {data.get('third_symbol', 'BS')}: {data.get('total_sales_third', 0):,.2f}\n"
            f"💳 Total Créditos: {data.get('credit_sales', 0):,.2f}\n"
            f"━━━━━━━━━━━━━━━━━━━━━━━\n"
        )
        if data.get('payments'):
            msg += "📊 *Desglose por Método:*\n"
            for pm in data['payments']:
                msg += f"   • {pm['method_name']}: {pm['currency_symbol']} {pm['amount']:,.2f}\n"

        import urllib.parse
        encoded_msg = urllib.parse.quote(msg)
        
        template = config.ubs_whatsapp_url_template or 'https://wa.me/{{phone}}?text={{message}}'
        url = template.replace('{{phone}}', config.ubs_whatsapp_phone).replace('{{message}}', encoded_msg)
        return url

    def ubs_send_whatsapp_summary(self):
        """Envía resumen gerencial de cierre de caja vía WhatsApp API usando config del POS."""
        self.ensure_one()
        config = self.config_id
        if not config.ubs_whatsapp_enabled:
            _logger.info("UBS POS V2 - WhatsApp deshabilitado para %s", config.name)
            return False

        whatsapp_phone = config.ubs_whatsapp_phone
        whatsapp_instance = config.ubs_whatsapp_instance
        
        # Fallback a parámetro de sistema si no hay instancia específica
        if not whatsapp_instance:
             whatsapp_instance = self.env['ir.config_parameter'].sudo().get_param('ubs.pos.whatsapp_instance')

        if not whatsapp_phone:
            _logger.warning("UBS POS V2 - WhatsApp habilitado pero sin teléfono en %s", config.name)
            return False

        data = self.ubs_get_closing_data()
        now = fields.Datetime.now()
        company_name = config.company_id.name or 'N/A'
        
        from odoo.http import request
        pos_user_id = request.session.get('ubs_pos_user_id') if request else None
        pos_user = self.env['ubs.pos.v2.user'].sudo().browse(pos_user_id) if pos_user_id else self.env['ubs.pos.v2.user']
        cashier_name = pos_user.name if pos_user.exists() else (self.user_id.name or 'N/A')

        msg = (
            f"🏦 *CIERRE DE CAJA — {company_name}*\n"
            f"━━━━━━━━━━━━━━━━━━━━━━━\n"
            f"👤 Cajero: {cashier_name}\n"
            f"📅 Fecha/Hora: {now.strftime('%d/%m/%Y %I:%M %p')}\n"
            f"📝 Nro. de Órdenes: {data.get('orders_count', 0)}\n"
            f"━━━━━━━━━━━━━━━━━━━━━━━\n"
            f"📈 Total Ventas {data.get('base_symbol', 'REF')}: {data.get('total_sales_base', 0):,.2f}\n"
            f"💵 Total Ventas {data.get('sec_symbol', 'USD')}: {data.get('total_sales_sec', 0):,.2f}\n"
            f"🇻🇪 Total Ventas {data.get('third_symbol', 'BS')}: {data.get('total_sales_third', 0):,.2f}\n"
            f"💳 Total Créditos: {data.get('credit_sales', 0):,.2f}\n"
            f"━━━━━━━━━━━━━━━━━━━━━━━\n"
        )

        # Desglose por método de pago
        if data.get('payments'):
            msg += "📊 *Desglose por Método:*\n"
            for pm in data['payments']:
                msg += f"   • {pm['method_name']}: {pm['currency_symbol']} {pm['amount']:,.2f}\n"

        _logger.info("UBS POS V2 - WhatsApp Cierre:\n%s", msg)

        try:
            import requests
            # Usar URL base del sistema o una por defecto si no existe
            whatsapp_url = self.env['ir.config_parameter'].sudo().get_param('ubs.pos.whatsapp_url')
            if not whatsapp_url:
                _logger.error("UBS POS V2 - Falta ubs.pos.whatsapp_url en Parámetros de Sistema")
                return False

            payload = {
                'phone': whatsapp_phone,
                'message': msg,
                'instance': whatsapp_instance
            }
            _logger.info("UBS POS V2 - Enviando WhatsApp a %s vía %s", whatsapp_phone, whatsapp_url)
            requests.post(whatsapp_url, json=payload, timeout=10)
            return True
        except Exception as e:
            _logger.error("UBS POS V2 - Error enviando WhatsApp: %s", str(e))
            return False

    # ─────────────────────────────────────────────────────────────────────────
    # BYPASS DE CIERRE — (Portado de V1)
    # ─────────────────────────────────────────────────────────────────────────

    def ubs_verify_pin(self, user_id, pin):
        """Valida el PIN de un usuario del POS V2."""
        user = self.env['ubs.pos.v2.user'].sudo().browse(user_id)
        if not pin:
            return {'error': 'PIN no proporcionado'}
        hashed_pin = hashlib.sha256(pin.encode()).hexdigest()
        if not user.exists() or user.pin != hashed_pin:
            return {'error': 'PIN incorrecto'}
        return {'success': True, 'role': user.role, 'name': user.name}

    def ubs_create_draft_order(self, partner_id=None, lines=None):
        """Crea una Sale Order en borrador (Apartar Orden) para vendedores."""
        self.ensure_one()
        if not lines:
            return {'error': 'No hay productos en el pedido'}
        
        sale_obj = self.env['sale.order']
        line_vals = []
        for l in lines:
            line_vals.append((0, 0, {
                'product_id': l['product_id'],
                'product_uom_qty': l['qty'],
                'price_unit': l['price_unit'],
                'discount': l.get('discount', 0.0),
            }))
        
        order = sale_obj.sudo().create({
            'partner_id': partner_id or self.env.ref('base.public_partner').id,
            'company_id': self.company_id.id,
            'pricelist_id': self.config_id.pricelist_id.id,
            'order_line': line_vals,
            'origin': f'Portal: {self.name}',
        })
        return {'success': True, 'order_id': order.id, 'name': order.name}

    def action_pos_session_closing_control(self):
        for session in self:
            pos_orders = self.env['pos.order'].search([('session_id', '=', session.id)])
            draft_moves = pos_orders.mapped('account_move').filtered(lambda m: m.state == 'draft')
            for move in draft_moves:
                try: move.action_post()
                except Exception:
                    orders = self.env['pos.order'].search([('account_move', '=', move.id)])
                    if orders: orders.write({'state': 'review'})
        return super(PosSession, self).action_pos_session_closing_control()
