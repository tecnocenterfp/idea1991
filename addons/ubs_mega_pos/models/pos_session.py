# -*- coding: utf-8 -*-
from odoo import models, fields, api
from odoo.exceptions import UserError
import logging

_logger = logging.getLogger(__name__)


class PosSession(models.Model):
    _inherit = 'pos.session'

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
    # SYNC DATA — payload completo para el frontend
    # ─────────────────────────────────────────────────────────────────────────

    def _ubs_get_session_data(self):
        """Retorna todo el payload de inicio del UBS MEGA POS."""
        self.ensure_one()
        config = self.config_id
        company = config.company_id

        base_currency = config.currency_id or company.currency_id
        sec_currency = config.secondary_currency_id
        third_currency = config.third_currency_id
        secondary_rate = config.secondary_currency_rate if sec_currency else 1.0
        third_rate = config.third_currency_rate if third_currency else 1.0

        nacional_third_rate = third_rate
        nacional_pl = self.env['product.pricelist'].sudo().search([('name', 'ilike', 'nacional'), ('company_id', 'in', [company.id, False])], limit=1)
        if nacional_pl and third_currency:
            bcv_curr = self.env['res.currency'].sudo().search([('name', '=', 'BCV')], limit=1)
            target_third = bcv_curr if bcv_curr else third_currency
            nacional_third_rate = base_currency._convert(1.0, target_third, company, fields.Date.today())

        # Cash control data
        cash_data = self.ubs_get_cash_control_data()

        # --- Productos ---
        warehouse = config.picking_type_id.warehouse_id
        product_objs = self.env['product.product'].with_context(
            warehouse=warehouse.id
        ).search([
            ('available_in_pos', '=', True),
            ('company_id', 'in', [company.id, False]),
        ])
        products = product_objs.read([
            'id', 'name', 'lst_price', 'standard_price',
            'uom_id', 'pos_categ_ids', 'taxes_id',
            'write_date', 'description_sale', 'barcode',
            'qty_available', 'type', 'product_tmpl_id',
        ])
        
        # PRE-CALCULATION FOR GRID: Fix 0.00 prices and set Nacional flags
        all_pls = self.env['product.pricelist'].sudo().search([('company_id', 'in', [company.id, False])])
        nacional_pls = all_pls.filtered(lambda p: 'nacional' in (p.name or '').lower())
        sorted_pls = sorted(all_pls, key=lambda p: 'nacional' not in (p.name or '').lower())

        nacional_cat_ids = set()
        if nacional_pls:
            ncat_items = self.env['product.pricelist.item'].sudo().search([
                ('pricelist_id', 'in', nacional_pls.ids),
                ('applied_on', '=', '2_product_category')
            ])
            nacional_cat_ids = set(ncat_items.mapped('categ_id').ids)

        # 1. Pre-fetch ALL specific pricelist rules (non-global) for these products
        specific_items = self.env['product.pricelist.item'].sudo().search([
            ('pricelist_id', 'in', all_pls.ids),
            ('applied_on', '!=', '3_global'),
            '|', ('date_start', '=', False), ('date_start', '<=', fields.Date.today()),
            '|', ('date_end', '=', False), ('date_end', '>=', fields.Date.today()),
            '|', ('product_id', 'in', product_objs.ids),
            '|', ('product_tmpl_id', 'in', product_objs.mapped('product_tmpl_id').ids),
            ('applied_on', '=', '2_product_category')
        ])

        # Organize rules by Product and Template for O(1) lookup
        prod_rules = {}
        tmpl_rules = {}
        for item in specific_items:
            pl_id = item.pricelist_id.id
            if item.product_id:
                prod_rules.setdefault(item.product_id.id, {}).setdefault(pl_id, []).append(item)
            elif item.product_tmpl_id:
                tmpl_rules.setdefault(item.product_tmpl_id.id, {}).setdefault(pl_id, []).append(item)

        product_dict = {p.id: p for p in product_objs}
        for p_data in products:
            p_obj = product_dict.get(p_data['id'])
            if not p_obj: continue

            # Determine specific pricelists for THIS product
            p_prod_rules = prod_rules.get(p_obj.id, {})
            p_tmpl_rules = tmpl_rules.get(p_obj.product_tmpl_id.id, {})
            
            # Categories check
            is_in_nacional_cat = any(cid in nacional_cat_ids for cid in (p_data.get('pos_categ_ids') or []))
            
            # Collect all PL IDs that have a SPECIFIC rule for this product
            this_prod_spec_pls = set(p_prod_rules.keys()) | set(p_tmpl_rules.keys())
            if is_in_nacional_cat:
                this_prod_spec_pls.update(nacional_pls.ids)

            allowed_pl_ids = list(this_prod_spec_pls) if this_prod_spec_pls else all_pls.ids
            p_data['is_nacional_price'] = False
            
            for pl in sorted_pls:
                if pl.id not in allowed_pl_ids:
                    continue
                
                if p_data.get('lst_price', 0) <= 0:
                    f_price = pl.with_context(pricelist_id=pl.id)._get_product_price(p_obj, 1.0)
                    if f_price > 0:
                        p_data['lst_price'] = f_price
                        # A product is National ONLY if it has a SPECIFIC rule in a National PL
                        is_pl_nac = 'nacional' in (pl.name or '').lower()
                        p_data['is_nacional_price'] = is_pl_nac and (pl.id in this_prod_spec_pls)
                        break
                else:
                    is_pl_nac = 'nacional' in (pl.name or '').lower()
                    p_data['is_nacional_price'] = is_pl_nac and (pl.id in this_prod_spec_pls)
                    # Force break on first applicable PL that defines its nature (Specific > Global)
                    if pl.id in this_prod_spec_pls:
                        break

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
                'ubs_require_reference': pm.ubs_require_reference,
                'ubs_is_credit': pm.ubs_is_credit,
                'ubs_is_courtesy': pm.ubs_is_courtesy,
                'is_secondary_currency': bool(
                    sec_currency and pm_currency.id == sec_currency.id
                ),
            })

        # --- Socios (todos, multi-empresa) ---
        partners = self.env['res.partner'].sudo().search_read(
            [],
            fields=[
                'id', 'name', 'barcode', 'email', 'phone',
                'property_product_pricelist', 'credit', 'credit_limit',
                'universal_id_type', 'universal_id_number', 'ubs_loyalty_points',
                'ubs_total_debt',
            ],
        )

        # --- Listas de precios ---
        pl_domain = [('company_id', 'in', [company.id, False])]
        if config.use_pricelist and config.available_pricelist_ids:
            pl_domain = [('id', 'in', config.available_pricelist_ids.ids)]
        pricelists = self.env['product.pricelist'].search_read(
            pl_domain, fields=['id', 'name', 'currency_id'],
        )
        pricelist_items = self.env['product.pricelist.item'].search_read(
            [('pricelist_id', 'in', [p['id'] for p in pricelists])],
            fields=[
                'id', 'pricelist_id', 'product_tmpl_id', 'product_id',
                'categ_id', 'applied_on', 'min_quantity', 'fixed_price', 'percent_price',
                'base', 'price_discount', 'price_surcharge', 'compute_price',
                'price_round', 'price_min_margin', 'price_max_margin',
            ],
        )

        # --- Impuestos ---
        taxes = self.env['account.tax'].search_read(
            [('company_id', 'in', [company.id, False])],
            fields=['id', 'name', 'amount', 'amount_type', 'price_include', 'include_base_amount'],
        )

        return {
            'session': {
                'id': self.id,
                'name': self.name,
                'state': self.state,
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
                # Security
                'ubs_protect_deletion': config.ubs_protect_deletion,
                'ubs_delete_password': config.ubs_delete_password,
                'ubs_discount_password': config.ubs_discount_password,
                'ubs_price_password': config.ubs_price_password,
                'ubs_credit_password': config.ubs_credit_password,
                'ubs_courtesy_password': config.ubs_courtesy_password,
                'ubs_cash_password': config.ubs_cash_password,
                'ubs_close_password': config.ubs_close_password,
                'ubs_refund_password': config.ubs_refund_password,
                # Labels
                'ubs_ptype_base_label': config.ubs_ptype_base_label,
                'ubs_ptype_sec_label': config.ubs_ptype_sec_label,
                'ubs_ptype_third_label': config.ubs_ptype_third_label,
                # Sales rules
                'ubs_allow_negative_sale': config.ubs_allow_negative_sale,
                'ubs_restrict_out_of_stock': config.ubs_restrict_out_of_stock,
                'ubs_allow_credit': config.ubs_allow_credit,
                # Loyalty
                'ubs_discount_product_id': config.ubs_discount_product_id.id if config.ubs_discount_product_id else False,
                'ubs_loyalty_points_per_currency': config.ubs_loyalty_points_per_currency,
                'ubs_loyalty_currency_per_point': config.ubs_loyalty_currency_per_point,
                'ubs_loyalty_password': config.ubs_loyalty_password,
                'ubs_loyalty_reward_mode': config.ubs_loyalty_reward_mode,
                'ubs_discount_product_ids': config.ubs_discount_product_ids.ids if config.ubs_discount_product_ids else [],
                'ubs_is_credit': True, # Para saber si el módulo soporta la extensión
                # Portal PWA Nativo integrado ('ubs_mega_pwa' se auto-habilita si instalas el módulo)
                'ubs_portal_url': '/mega_pwa/app',
                # Cash
                'default_cash': config.default_cash,
            },
            'products': products,
            'payment_methods': payment_methods,
            'partners': partners,
            'pricelists': pricelists,
            'pricelist_items': pricelist_items,
            'taxes': taxes,
            'cash_data': cash_data,
        }

    # ─────────────────────────────────────────────────────────────────────────
    # MÉTODOS RPC — llamados desde el frontend
    # ─────────────────────────────────────────────────────────────────────────

    def ubs_get_cash_control_data(self):
        """Datos de control de caja para apertura."""
        self.ensure_one()
        user_domain = [('company_id', 'in', [self.company_id.id, False])]
        if hasattr(self.config_id, 'basic_employee_ids') and self.config_id.basic_employee_ids:
            auth_user_ids = self.config_id.basic_employee_ids.mapped('user_id').ids
            user_domain.append(('id', 'in', auth_user_ids))
        else:
            pos_group = self.env.ref('point_of_sale.group_pos_user', raise_if_not_found=False)
            if pos_group:
                user_domain.append(('group_ids', 'in', [pos_group.id]))

        users = self.env['res.users'].sudo().search_read(user_domain, ['id', 'name'])
        default_cash = self.config_id.default_cash if self.config_id.cash_control else 0.0

        return {
            'users': users,
            'state': self.state,
            'default_opening_cash': default_cash,
            'cash_control_enabled': self.config_id.cash_control,
            'current_user_id': self.env.user.id,
            'secondary_currency_id': (
                self.config_id.secondary_currency_id.id
                if hasattr(self.config_id, 'secondary_currency_id') and self.config_id.secondary_currency_id
                else False
            ),
        }

    def ubs_open_session(self, opening_balance=0.0, opening_balance_sec=0.0, opening_balance_third=0.0):
        """Abre la sesión con balances en las tres monedas."""
        self.ensure_one()
        if self.state != 'opening_control':
            return {'error': 'La sesión no está en control de apertura.'}
        try:
            # Primero llamamos al open estándar de Odoo
            self.action_pos_session_open()
            
            # Y luego forzamos que el balance sea exactamente el que el usuario digitó,
            # ya que Odoo suele heredar el default_cash que arrastra el cierre anterior.
            self.write({
                'cash_register_balance_start': opening_balance,
                'ubs_cash_balance_start_sec': opening_balance_sec,
                'ubs_cash_balance_start_third': opening_balance_third,
            })
            
            self.invalidate_recordset(['state'])
            if self.state == 'opening_control':
                self.write({'state': 'opened'})
            return {'success': True, 'state': self.state}
        except Exception as e:
            import traceback
            import logging
            logging.getLogger(__name__).error("MEGA POS OPEN SESSION ERROR: %s\n%s", str(e), traceback.format_exc())
            return {'error': str(e)}

    def ubs_cash_move(self, amount, reason, move_type):
        """Registra entrada/salida de efectivo. move_type: 'in' | 'out'"""
        self.ensure_one()
        if self.state != 'opened':
            return {'error': 'La sesión debe estar abierta para registrar movimientos.'}
        try:
            self.try_cash_in_out(move_type, abs(amount), reason, False, {})
            return {'success': True}
        except Exception as e:
            return {'error': str(e)}

    def ubs_get_closing_data(self):
        """Datos para la pantalla de cierre desglosados en tres monedas."""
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
            if is_sec:
                physical_amt = base_amt * sec_rate
            elif is_third:
                physical_amt = base_amt * third_rate
            else:
                physical_amt = base_amt

            payments_summary.append({
                'method_name': method.name,
                'amount': physical_amt,
                'currency_symbol': pm_currency.symbol,
            })
            
            if method.ubs_is_credit:
                credit_sales += base_amt
            elif 'efectivo' in method.name.lower() or 'cash' in method.name.lower() or 'divisa' in method.name.lower():
                if is_sec:
                    expected_cash_sec += physical_amt
                elif is_third:
                    expected_cash_third += physical_amt
                else:
                    expected_cash_base += physical_amt

        cash_moves = []
        # In Odoo 17, account.bank.statement.line uses 'pos_session_id' only if the module field exists.
        # Safer: search by pos_session link via statement
        try:
            move_lines = self.env['account.bank.statement.line'].search(
                [('statement_id.pos_session_id', '=', self.id)]
            )
        except Exception:
            move_lines = self.env['account.bank.statement.line'].browse()
        for line in move_lines:
            cash_moves.append({
                'name': line.payment_ref or line.narration or '—',
                'amount': line.amount,
            })
            expected_cash_base += line.amount

        return {
            'payments': payments_summary,
            'cash_moves': cash_moves,
            'orders_count': self.order_count,
            'opening_balance': self.cash_register_balance_start or 0.0,
            'opening_balance_sec': self.ubs_cash_balance_start_sec or 0.0,
            'opening_balance_third': self.ubs_cash_balance_start_third or 0.0,
            'expected_cash_base': expected_cash_base,
            'expected_cash_sec': expected_cash_sec,
            'expected_cash_third': expected_cash_third,
            'expected_cash': expected_cash_base,
            'credit_sales': credit_sales,
            'whatsapp_number': config.ubs_whatsapp_notify_number or '',
        }

    def _ubs_auto_post_draft_invoices(self):
        """Busca y postea facturas en borrador ligadas a esta sesión."""
        self.ensure_one()
        # Buscamos órdenes de esta sesión que tengan una factura vinculada en estado borrador
        orders = self.env['pos.order'].search([
            ('session_id', '=', self.id),
            ('account_move', '!=', False)
        ])
        draft_invoices = orders.mapped('account_move').filtered(lambda m: m.state == 'draft')
        
        if draft_invoices:
            _logger.info("UBS MEGA POS: Posteando %s facturas en borrador de la sesión %s", len(draft_invoices), self.name)
            for inv in draft_invoices:
                try:
                    inv.action_post()
                except Exception as e:
                    _logger.error("UBS MEGA POS: Error al postear factura %s: %s", inv.name, str(e))

    def ubs_close_session_details(self, closing_cash=0.0, notes='', closing_cash_secondary=0.0, closing_cash_third=0.0):
        """Cierra la sesión con conteo final de efectivo en tres monedas."""
        self.ensure_one()
        if self.state not in ('opened', 'closing_control'):
            return {'error': f'La sesión no puede cerrarse (estado: {self.state}).'}
        
        # Auto-post draft invoices to avoid blocking
        self._ubs_auto_post_draft_invoices()

        try:
            self.write({
                'cash_register_balance_end_real': closing_cash,
                'ubs_cash_balance_end_real_sec': closing_cash_secondary,
                'ubs_cash_balance_end_real_third': closing_cash_third,
            })
            if closing_cash > 0:
                try:
                    self.try_cash_in_out('out', closing_cash, 'Retiro Automático por Cierre de Caja', False, {})
                except Exception as e:
                    import logging
                    logging.getLogger(__name__).warning('MEGA POS: No se pudo hacer retiro automático: %s', e)
            if self.state == 'opened':
                self.action_pos_session_closing_control()
            
            # Si el action_pos_session_closing_control no cerró la sesión automáticamente (por diferencias o configs),
            # validamos manualmente para forzar el estado 'closed'.
            if self.state != 'closed':
                self._validate_session()
            
            return {'success': True, 'state': self.state}
        except Exception as e:
            import traceback
            import logging
            logging.getLogger(__name__).error('MEGA POS ERROR AL CERRAR SESION: %s\n%s', str(e), traceback.format_exc())
            return {'error': str(e)}

    def ubs_create_partner(self, vals):
        """Crea un nuevo cliente desde el POS con validación de duplicados."""
        email = vals.get('email', '').strip()
        if email:
            existing = self.env['res.partner'].search([('email', '=', email)], limit=1)
            if existing:
                raise UserError(f'El correo {email} ya está registrado con {existing.name}.')
        id_number = vals.get('universal_id_number', '').strip()
        if id_number:
            existing = self.env['res.partner'].search([('universal_id_number', '=', id_number)], limit=1)
            if existing:
                raise UserError(f'El número de documento {id_number} ya está registrado con {existing.name}.')

        create_vals = dict(vals)
        create_vals.update({'customer_rank': 1, 'supplier_rank': 1, 'company_id': False})
        partner = self.env['res.partner'].sudo().create(create_vals)
        return {
            'id': partner.id,
            'name': partner.name,
            'barcode': partner.barcode,
            'email': partner.email,
            'phone': partner.phone,
            'universal_id_type': partner.universal_id_type,
            'universal_id_number': partner.universal_id_number,
            'property_product_pricelist': partner.property_product_pricelist.id if partner.property_product_pricelist else False,
            'credit': partner.credit,
            'credit_limit': partner.credit_limit,
            'ubs_loyalty_points': partner.ubs_loyalty_points,
        }

    def ubs_archive_partner(self, partner_id):
        partner = self.env['res.partner'].browse(partner_id)
        if partner.exists():
            partner.write({'active': False})
            return True
        return False

    @api.model
    def ubs_verify_pin(self, user_id, pin):
        if not pin:
            return {'success': False, 'error': 'PIN no proporcionado.'}
        user = self.env['res.users'].sudo().browse(int(user_id))
        if not user.exists():
            return {'success': False, 'error': 'Usuario no válido.'}
        if user.pin == str(pin):
            return {'success': True}
        return {'success': False, 'error': 'PIN incorrecto.'}

    def ubs_get_orders_for_refund(self, query=''):
        domain = [('state', 'in', ['paid', 'done', 'invoiced'])]
        if query:
            domain += ['|', ('pos_reference', 'ilike', query), ('partner_id.name', 'ilike', query)]
        orders = self.env['pos.order'].search_read(
            domain,
            fields=['id', 'pos_reference', 'partner_id', 'date_order', 'amount_total', 'currency_id'],
            limit=20,
            order='date_order desc',
        )
        results = []
        for o in orders:
            results.append({
                'id': o['id'],
                'ref': o['pos_reference'],
                'partner_name': o['partner_id'][1] if o['partner_id'] else 'Consumidor Final',
                'date': fields.Datetime.to_string(o['date_order']),
                'total': o['amount_total'],
                'currency_symbol': self.env['res.currency'].browse(o['currency_id'][0]).symbol,
            })
        return results

    # ─────────────────────────────────────────────────────────────────────────
    # PEDIDOS RECIENTES
    # ─────────────────────────────────────────────────────────────────────────
    def ubs_get_recent_orders(self):
        """Retorna las ultimas 5 ordenes de la sesión activa en el POS"""
        self.ensure_one()
        orders = self.env['pos.order'].search([('session_id', '=', self.id)], order='id desc', limit=5)
        
        result = []
        for o in orders:
            result.append({
                'id': o.id,
                'name': o.pos_reference or o.name,
                'partner': o.partner_id.name if o.partner_id else 'Consumidor Final',
                'amount_total': o.amount_total,
                'date_order': o.date_order.strftime('%d/%m/%Y %H:%M') if o.date_order else '',
                'state': o.state,
                'lines': [{'product': l.product_id.name, 'qty': l.qty, 'price': l.price_subtotal_incl} for l in o.lines]
            })
            
        return result

    def ubs_get_order_details(self, order_id):
        order = self.env['pos.order'].browse(order_id)
        if not order.exists():
            return {'error': 'Pedido no encontrado'}
        lines = []
        for line in order.lines:
            lines.append({
                'id': line.id,
                'product_id': line.product_id.id,
                'product_name': line.product_id.name,
                'qty': line.qty,
                'price_unit': line.price_unit,
                'discount': line.discount,
                'tax_ids': line.tax_ids_after_fiscal_position.ids,
                'price_subtotal_incl': line.price_subtotal_incl,
            })
        return {
            'id': order.id,
            'ref': order.pos_reference,
            'invoice_ref': order.account_move.name if order.account_move else False,
            'partner_id': order.partner_id.id,
            'partner_name': order.partner_id.name or 'Consumidor Final',
            'partner_vat': order.partner_id.vat or '',
            'partner_phone': order.partner_id.phone or '',
            'date_order': fields.Datetime.to_string(order.date_order),
            'pricelist_id': order.pricelist_id.id if order.pricelist_id else False,
            'lines': lines,
        }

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

    def ubs_get_partner_info(self, partner_id):
        """Retorna información completa de un socio para el POS (caso de socios nuevos)."""
        partner = self.env['res.partner'].sudo().browse(partner_id)
        if not partner.exists():
            return {'error': 'Socio no encontrado.'}
        
        return {
            'id': partner.id,
            'name': partner.name,
            'barcode': partner.barcode,
            'email': partner.email,
            'phone': partner.phone,
            'universal_id_type': partner.universal_id_type,
            'universal_id_number': partner.universal_id_number,
            'property_product_pricelist': partner.property_product_pricelist.id if partner.property_product_pricelist else False,
            'credit': partner.credit,
            'credit_limit': partner.credit_limit,
            'ubs_loyalty_points': partner.ubs_loyalty_points,
            'ubs_total_debt': partner.ubs_total_debt,
        }

    def ubs_delete_portal_order(self, order_id=None, **kwargs):
        if not order_id:
            return {'error': 'ID de pedido no proporcionado.'}
        order = self.env['sale.order'].sudo().browse(order_id)
        if order.exists() and order.state in ['draft', 'sent']:
            order.unlink()
            return {'success': True}
        return {'error': 'No se pudo eliminar el pedido.'}

    def ubs_get_product_info(self, product_id, pricelist_id=None, qty=1.0):
        """Retorna información completa del producto: stock, precios 3 monedas, accesorios, alternos y opciones."""
        self.ensure_one()
        product = self.env['product.product'].sudo().browse(product_id)
        if not product.exists():
            return {'error': 'Producto no encontrado.'}

        config = self.config_id
        company = config.company_id

        # ── MONEDAS ───────────────────────────────────────────────────────────
        base_currency    = config.currency_id or company.currency_id
        sec_currency     = config.secondary_currency_id
        third_currency   = config.third_currency_id
        
        _logger.info("[PriceDebug] === START ubs_get_product_info v5 (Strict Scale Fix) ===")
        _logger.info("[PriceDebug] product=%s, pricelist_id=%s, qty=%s", product_id, pricelist_id, qty)
        
        # Establish active pricelist
        active_pricelist = False
        if pricelist_id:
            active_pricelist = self.env['product.pricelist'].sudo().browse(pricelist_id)
        
        if not active_pricelist or not active_pricelist.exists():
            active_pricelist = config.pricelist_id

        if not active_pricelist or not active_pricelist.exists():
            active_pricelist = self.env['product.pricelist'].sudo().search([('company_id', 'in', [company.id, False])], limit=1)

        # STRICT NATIONAL DETECTION:
        # A product is Nacional ONLY if:
        #   1. The ACTIVE pricelist name contains 'nacional', AND
        #   2. The product has an EXPLICIT (non-global) rule in THAT pricelist
        # This prevents imported products from inheriting nacional pricing via category.
        is_nacional = False
        pl_name_low = (active_pricelist.name or '').lower()
        if 'nacional' in pl_name_low:
            has_explicit_rule = self.env['product.pricelist.item'].sudo().search_count([
                ('pricelist_id', '=', active_pricelist.id),
                ('applied_on', '!=', '3_global'),
                '|', ('product_id', '=', product.id),
                '|', ('product_tmpl_id', '=', product.product_tmpl_id.id),
                '&', ('applied_on', '=', '2_product_category'), ('categ_id', 'parent_of', product.categ_id.id)
            ])
            is_nacional = bool(has_explicit_rule)

        _logger.info("[PriceDebug] Using PL: %s (ID: %s, is_nacional: %s)", active_pricelist.name, active_pricelist.id, is_nacional)
        
        # Calculate base price with context
        q = float(qty or 1.0)
        base_price = active_pricelist.with_context(pricelist_id=active_pricelist.id)._get_product_price(product, q)
        
        if base_price <= 0.0:
            base_price = product.lst_price

        pl_currency = active_pricelist.currency_id
        
        # Compute the nacional_third_rate the SAME WAY as _ubs_get_session_data does it
        # so the modal matches the product grid display.
        nacional_third_rate = config.third_currency_rate if third_currency else 1.0
        if is_nacional and third_currency:
            bcv_curr = self.env['res.currency'].sudo().search([('name', '=', 'BCV')], limit=1)
            target_third = bcv_curr if bcv_curr else third_currency
            try:
                nacional_third_rate = base_currency.with_context(ubs_use_original_rate=True)._convert(
                    1.0, target_third, company, fields.Date.today()
                )
            except Exception:
                nacional_third_rate = config.third_rate or 1.0

        _logger.info("[PriceDebug] nacional_third_rate computed: %s", nacional_third_rate)

        def _convert_price(amount, to_curr):
            if not to_curr or amount <= 0: return 0.0
            
            # THE CORE RULE: 
            # If the ACTIVE pricelist is "Nacional", then REF (base) and $ (secondary) are 1:1.
            # VEF (third) = base_price * nacional_third_rate (real BCV, not formula-inflated).
            
            if is_nacional:
                # 1:1 bypass for REF and $
                if to_curr.id == base_currency.id or (sec_currency and to_curr.id == sec_currency.id):
                    return amount
                # For VEF/third: use the pre-computed nacional_third_rate (matches the grid)
                if third_currency and to_curr.id == third_currency.id:
                    return amount * nacional_third_rate
                source_curr = base_currency
            else:
                # For Importado, if target is Secondary ($), apply the dynamic business factor.
                if sec_currency and to_curr.id == sec_currency.id:
                    rate = config.secondary_currency_rate or config.secondary_rate or 1.0
                    return amount * rate
                source_curr = pl_currency
                
            if source_curr.id == to_curr.id:
                return amount
                
            try:
                res = source_curr.with_context(pricelist_id=active_pricelist.id)._convert(
                    amount, to_curr, company, fields.Date.today()
                )
                return res
            except Exception:
                return amount if to_curr.id == base_currency.id else 0.0

        prices_summary = {
            'base':  {'sym': base_currency.symbol,  'price': round(_convert_price(base_price, base_currency), 2)},
            'sec':   {'sym': sec_currency.symbol,   'price': round(_convert_price(base_price, sec_currency), 2)} if sec_currency else {'sym': '?', 'price': 0},
            'third': {'sym': third_currency.symbol, 'price': round(_convert_price(base_price, third_currency), 2)} if third_currency else {'sym': '?', 'price': 0},
        }
        _logger.info("[PriceDebug] FINAL prices_summary for %s: %s", active_pricelist.name, prices_summary)

        # ── STOCK MULTI-EMPRESA ───────────────────────────────────────────────
        stock_info = []
        warehouses = self.env['stock.warehouse'].sudo().search([])
        for wh in warehouses:
            quants = self.env['stock.quant'].sudo().search([
                ('product_id', '=', product.id),
                ('location_id', 'child_of', wh.lot_stock_id.id)
            ])
            qty_available = sum(quants.mapped('quantity')) - sum(quants.mapped('reserved_quantity'))
            if qty_available > 0 or wh.company_id.id == company.id:
                stock_info.append({
                    'warehouse': wh.name,
                    'company': wh.company_id.name,
                    'is_current': wh.company_id.id == company.id,
                    'qty': qty_available
                })
        stock_info.sort(key=lambda x: not x['is_current'])

        # ── LISTAS DE PRECIOS CON ESCALAS ─────────────────────────────────────
        price_info = []
        pricelists = self.env['product.pricelist'].sudo().search([
            ('company_id', 'in', [company.id, False])
        ])
        today = fields.Date.context_today(self)
        domain = [
            ('pricelist_id', 'in', pricelists.ids),
            '|', ('date_start', '=', False), ('date_start', '<=', today),
            '|', ('date_end', '=', False), ('date_end', '>=', today),
            '|', ('applied_on', '=', '3_global'),
            '|', '&', ('applied_on', '=', '2_product_category'), ('categ_id', 'parent_of', product.categ_id.id),
            '|', '&', ('applied_on', '=', '1_product'), ('product_tmpl_id', '=', product.product_tmpl_id.id),
                 '&', ('applied_on', '=', '0_product_variant'), ('product_id', '=', product.id)
        ]
        # FIX: order by applied_on ASC to prioritize Variant > Product > Category > Global
        items = self.env['product.pricelist.item'].sudo().search(domain, order='applied_on asc, min_quantity asc')

        # Detect specific pricelists (those with specific rules)
        specific_pl_ids = set(item.pricelist_id.id for item in items if item.applied_on != '3_global')
        
        pl_dict = {}
        for pl in pricelists:
            pl_id = pl.id
            
            # EXCLUSIVITY RULE: If there are specific pricelists found, and this one is NOT specific, skip it.
            # This prevents "Nacional" specific products from showing "Importado" global prices and vice versa.
            if specific_pl_ids and pl_id not in specific_pl_ids:
                continue

            pl_is_nac = 'nacional' in (pl.name or '').lower()
            pl_dict[pl_id] = {
                'pricelist_id': pl_id,
                'pricelist_name': pl.name,
                'currency_symbol': pl.currency_id.symbol,
                'is_nacional': pl_is_nac,
                'rules': [],
            }
            try:
                # Use standard Odoo logic to get base price for 1 unit
                # IMPORTANT: Use the actual PL id in context for proper formula evaluation
                bp = pl.with_context(pricelist_id=pl_id)._get_product_price(product, 1.0)
                pl_dict[pl_id]['base_price'] = bp
            except Exception:
                pl_dict[pl_id]['base_price'] = product.lst_price

        for item in items:
            pl_id = item.pricelist_id.id
            if pl_id not in pl_dict:
                continue
                
            existing_mq = [r['min_quantity'] for r in pl_dict[pl_id]['rules']]
            if item.min_quantity in existing_mq:
                continue
            
            try:
                # Get the actual rule price for this quantity
                price_val = item.pricelist_id.with_context(pricelist_id=pl_id)._get_product_price(product, item.min_quantity or 1.0)
            except Exception:
                price_val = 0.0

            if price_val > 0:
                pl_dict[pl_id]['rules'].append({
                    'id': item.id,
                    'min_quantity': item.min_quantity,
                    'price': price_val,
                    'desc': f"Desde {int(item.min_quantity)} und." if item.min_quantity > 1 else "Base"
                })

        # Final pass: Ensure every (filtered) pricelist has at least 1 rule (the base price) so it's not empty
        for dat in pl_dict.values():
            if not dat['rules'] and dat.get('base_price'):
                dat['rules'].append({
                    'id': 0,
                    'min_quantity': 1.0,
                    'price': dat['base_price'],
                    'desc': "Base"
                })
            
            if dat['rules']:
                dat['rules'].sort(key=lambda x: x['min_quantity'])
                price_info.append(dat)

        # Ensure active_pricelist is FIRST in the table for user convenience
        price_info.sort(key=lambda x: x['pricelist_id'] != active_pricelist.id)

        # ── HELPER para productos relacionados ────────────────────────────────
        tmpl = product.product_tmpl_id.sudo()

        def _tmpl_to_item(t):
            variants = t.product_variant_ids
            p = variants[0] if variants else False
            return {
                'id': p.id if p else t.id,
                'name': t.name,
                'price': p.lst_price if p else t.list_price,
                'image_url': f'/web/image/product.product/{p.id}/image_128' if p else '',
            }

        # ── PRODUCTOS OPCIONALES (optional_product_ids) ───────────────────────
        optional_products = [_tmpl_to_item(t) for t in tmpl.optional_product_ids]

        # ── ACCESORIOS REALES (accessory_product_ids) ─────────────────────────
        real_accessories = []
        if hasattr(tmpl, 'accessory_product_ids'):
            real_accessories = [_tmpl_to_item(t) for t in tmpl.accessory_product_ids]

        # ── ALTERNOS (alternative_product_ids) ───────────────────────────────
        alternates = [_tmpl_to_item(t) for t in tmpl.alternative_product_ids]

        # ── OPCIONES / VARIANTES (atributos del template) ─────────────────────
        options = []
        for attr_line in tmpl.attribute_line_ids:
            options.append({
                'attribute': attr_line.attribute_id.name,
                'values': [v.name for v in attr_line.value_ids],
            })

        return {
            'stock': stock_info,
            'prices': price_info,
            'prices_summary': prices_summary,
            'optional_products': optional_products,
            'accessories': real_accessories,
            'alternates': alternates,
            'options': options,
        }

    def ubs_get_partner_debt_breakdown(self, partner_id):
        """Retorna el desglose de deuda de un cliente específico (puente RPC)."""
        self.ensure_one()
        partner = self.env['res.partner'].sudo().browse(partner_id)
        if not partner.exists():
            return []
        return partner.ubs_get_debt_breakdown()

    def ubs_get_stock_availability(self, product_id):
        """Retorna la disponibilidad de stock multi-almacén y datos del producto (puente RPC)."""
        product = self.env['product.product'].sudo().browse(product_id)
        if not product.exists():
            return {'product': {}, 'locations': []}
            
        quants = self.env['stock.quant'].sudo().search([
            ('product_id', '=', product_id),
            ('location_id.usage', '=', 'internal'),
        ])
        
        locations_dict = {}
        for quant in quants:
            if quant.quantity == 0:
                continue
            loc_id = quant.location_id.id
            if loc_id not in locations_dict:
                wh_name = quant.location_id.warehouse_id.name or 'Almacén General'
                # Construir una ruta legible de ubicación, por ejemplo: WH/Stock/Estante 1, ignorando el primer nivel (WH) si se quiere resumir, o usar display_name
                loc_name = quant.location_id.display_name
                if loc_name.startswith('WH/'):
                    loc_name = loc_name.replace('WH/', 'ALMACÉN/')
                
                comp_name = quant.company_id.name or 'Principal'
                if 'YourCompany' in comp_name or 'My Company' in comp_name:
                    comp_name = 'Empresa Principal'
                    
                locations_dict[loc_id] = {
                    'warehouse': wh_name,
                    'location': loc_name,
                    'company': comp_name,
                    'qty': 0.0
                }
            locations_dict[loc_id]['qty'] += quant.quantity
            
        locations_list = sorted(locations_dict.values(), key=lambda x: x['qty'], reverse=True)
        
        return {
            'product': {
                'id': product.id,
                'name': product.name,
                'barcode': product.barcode or '',
                'default_code': product.default_code or '',
                'lst_price': product.lst_price,
                'standard_price': product.standard_price,
            },
            'locations': locations_list
        }

    def ubs_validate_coupon(self, code, current_partner_id=None):
        """Valida un cupón de descuento (puente RPC)."""
        coupon = self.env['ubs.mega.coupon'].sudo().search([('name', '=', code)], limit=1)
        if not coupon:
            return {'error': 'Cupón no encontrado o inválido.'}
        if not coupon.active:
            return {'error': 'El cupón está inactivo.'}
        if coupon.is_used:
            return {'error': 'El cupón ya fue utilizado.'}
        if coupon.partner_id and coupon.partner_id.id != current_partner_id:
            return {'error': 'El cupón pertenece a otro cliente.'}
        return {
            'id': coupon.id,
            'name': coupon.name,
            'discount_percentage': coupon.discount_percentage,
            'discount_fixed': coupon.discount_fixed,
        }

    # ─────────────────────────────────────────────────────────────────────────
    # OVERRIDE CIERRE DE SESIÓN — Bypass de Facturas en Borrador
    # ─────────────────────────────────────────────────────────────────────────

    def action_pos_session_closing_control(self):
        """
        Bypass de cierre para el UBS MEGA POS:
        1. Identifica TODAS las facturas en borrador de la sesión.
        2. Intenta postearlas una última vez.
        3. Si fallan, mueve las órdenes vinculadas a 'review' para que Odoo no las valide como 'to_invoice' pendientes.
        """
        for session in self:
            _logger.info("UBS MEGA POS: Iniciando control de cierre agresivo para sesión %s", session.name)
            
            # In Odoo 17, account.move does not have pos_session_id directly.
            # We find draft invoices via the POS orders that belong to this session.
            pos_orders = self.env['pos.order'].search([('session_id', '=', session.id)])
            draft_move_ids = pos_orders.mapped('account_move').filtered(lambda m: m.state == 'draft')
            draft_moves = draft_move_ids
            
            if draft_moves:
                _logger.info("UBS MEGA POS: Encontradas %s facturas en borrador.", len(draft_moves))
                for move in draft_moves:
                    try:
                        move.action_post()
                        _logger.info("UBS MEGA POS: Factura %s posteada exitosamente.", move.name)
                    except Exception as e:
                        _logger.warning("UBS MEGA POS: No se pudo postear factura %s: %s. Desvinculando para permitir cierre.", move.name, e)
                        # Buscar órdenes vinculadas a esta factura
                        orders = self.env['pos.order'].search([('account_move', '=', move.id)])
                        if orders:
                            orders.write({'state': 'review'})
            
            # También buscar órdenes en estado 'invoiced' sin factura o con factura fallida (por seguridad)
            problematic_orders = self.env['pos.order'].search([
                ('session_id', '=', session.id),
                ('state', '=', 'invoiced'),
                '|', ('account_move', '=', False), ('account_move.state', '=', 'draft')
            ])
            if problematic_orders:
                problematic_orders.write({'state': 'review'})

            # Llamar al super()
            try:
                return super(PosSession, session).action_pos_session_closing_control()
            except Exception as e:
                _logger.error("UBS MEGA POS: Error persistente en cierre de sesión: %s", e)
                raise e

    def ubs_get_customer_coupons(self, partner_id):
        """Retorna los cupones disponibles de un cliente y sus puntos (puente RPC)."""
        domain = [
            ('active', '=', True),
            ('is_used', '=', False),
            '|', ('partner_id', '=', partner_id), ('partner_id', '=', False),
        ]
        coupons = self.env['ubs.mega.coupon'].sudo().search_read(
            domain, ['id', 'name', 'discount_percentage', 'discount_fixed', 'partner_id'],
        )
        current_points = 0.0
        if partner_id:
            partner = self.env['res.partner'].sudo().browse(partner_id)
            if partner.exists():
                current_points = partner.ubs_loyalty_points
        return {'coupons': coupons, 'points': current_points}
