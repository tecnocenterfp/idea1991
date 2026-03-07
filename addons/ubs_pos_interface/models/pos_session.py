from odoo import models, fields, api
from odoo.exceptions import UserError

class PosSession(models.Model):
    _inherit = 'pos.session'

    ubs_cash_register_balance_start_sec = fields.Float(
        string="Saldo Inicial en Segunda Moneda",
        help="Efectivo inicial registrado en la moneda secundaria al abrir la sesión.",
        readonly=True
    )

    def _ubs_get_session_data(self):
        """
        Builds the full data payload for the UBS POS Interface frontend.
        Returns a dict with session, config, products, payment methods, and currency info.
        """
        self.ensure_one()
        config = self.config_id
        company = config.company_id
        
        # Inject Cash Control Data
        cash_data = self.ubs_get_cash_control_data()

        # --- Currency data ---
        base_currency = config.currency_id or company.currency_id
        sec_currency = config.secondary_currency_id
        secondary_rate = config.secondary_currency_rate if sec_currency else 1.0

        # --- Products available in POS ---
        warehouse = config.picking_type_id.warehouse_id
        product_domain = [
            ('available_in_pos', '=', True),
            ('company_id', 'in', [company.id, False]),
        ]
        product_objs = self.env['product.product'].with_context(
            warehouse=warehouse.id
        ).search(product_domain)
        
        products = product_objs.read([
            'id', 'name', 'lst_price', 'standard_price',
            'uom_id', 'pos_categ_ids', 'taxes_id',
            'write_date', 'description_sale', 'barcode',
            'qty_available', 'type', 'product_tmpl_id',
        ])

        # --- Payment methods ---
        payment_methods = []
        for pm in config.payment_method_ids:
            # In Odoo 19, currency is on the journal or company
            pm_currency = pm.journal_id.currency_id or pm.company_id.currency_id
            payment_methods.append({
                'id': pm.id,
                'name': pm.name,
                'currency_id': pm_currency.id,
                'currency_name': pm_currency.name,
                'currency_symbol': pm_currency.symbol,
                'ubs_require_reference': pm.ubs_require_reference,
                'is_secondary_currency': (
                    sec_currency and pm_currency.id == sec_currency.id
                ),
            })

        # --- Partners (Customers) ---
        # Globalizado: Usar sudo() para traer todos los clientes de todas las compañías
        partners = self.env['res.partner'].sudo().search_read(
            [],
            fields=[
                'id', 'name', 'barcode', 'email', 'phone', 
                'property_product_pricelist', 'credit', 'credit_limit',
                'universal_id_type', 'universal_id_number', 'ubs_loyalty_points'
            ],
        )

        # --- Price Lists ---
        # Only show pricelists assigned to this POS if configured, else all company pricelists
        pl_domain = [('company_id', 'in', [company.id, False])]
        if config.use_pricelist and config.available_pricelist_ids:
             pl_domain = [('id', 'in', config.available_pricelist_ids.ids)]
             
        pricelists = self.env['product.pricelist'].search_read(
            pl_domain,
            fields=['id', 'name', 'currency_id'],
        )
        
        # Fetch items for these pricelists
        pricelist_items = self.env['product.pricelist.item'].search_read(
            [('pricelist_id', 'in', [p['id'] for p in pricelists])],
            fields=[
                'id', 'pricelist_id', 'product_tmpl_id', 'product_id', 
                'categ_id', 'min_quantity', 'fixed_price', 'percent_price',
                'base', 'price_discount', 'price_surcharge', 'price_round',
                'price_min_margin', 'price_max_margin'
            ],
        )

        # --- Taxes ---
        taxes = self.env['account.tax'].search_read(
            [('company_id', 'in', [company.id, False])],
            fields=['id', 'name', 'amount', 'amount_type', 'price_include', 'include_base_amount']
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
                'iface_tax_included': config.iface_tax_included,
                'ubs_protect_deletion': config.ubs_protect_deletion,
                'ubs_delete_password': config.ubs_delete_password,
                'ubs_discount_password': config.ubs_discount_password,
                'ubs_ptype_base_label': config.ubs_ptype_base_label,
                'ubs_ptype_sec_label': config.ubs_ptype_sec_label,
                'ubs_discount_product_id': config.ubs_discount_product_id.id if config.ubs_discount_product_id else False,
                'ubs_loyalty_points_per_currency': config.ubs_loyalty_points_per_currency,
                'ubs_loyalty_currency_per_point': config.ubs_loyalty_currency_per_point,
                'ubs_allow_negative_sale': config.ubs_allow_negative_sale,
                'ubs_restrict_out_of_stock': config.ubs_restrict_out_of_stock,
                'ubs_allow_credit': config.ubs_allow_credit,
                'ubs_credit_password': config.ubs_credit_password,
                'ubs_loyalty_password': config.ubs_loyalty_password,
            },
            'products': products,
            'payment_methods': payment_methods,
            'partners': partners,
            'pricelists': pricelists,
            'pricelist_items': pricelist_items,
            'taxes': taxes,
            'cash_data': cash_data,
        }

    def ubs_get_session_summary(self):
        """Returns a summary of payments and sales for the current session."""
        self.ensure_one()
        payments_data = self.env['pos.payment'].read_group(
            [('session_id', '=', self.id)],
            ['payment_method_id', 'amount'],
            ['payment_method_id']
        )
        
        summary = []
        total_p = 0
        for p in payments_data:
            method = self.env['pos.payment.method'].browse(p['payment_method_id'][0])
            pm_currency = method.journal_id.currency_id or method.company_id.currency_id
            is_sec = self.config_id.secondary_currency_id and pm_currency.id == self.config_id.secondary_currency_id.id
            
            amount = p['amount']
            if is_sec and self.config_id.secondary_currency_rate:
                amount *= self.config_id.secondary_currency_rate

            summary.append({
                'name': method.name,
                'amount': amount,
                'symbol': pm_currency.symbol
            })
            total_p += p['amount']

        return {
            'payments': summary,
            'total_payments': total_p,
            'orders_count': self.order_count,
        }

    def ubs_create_partner(self, vals):
        """Creates a new partner and returns its data for the POS."""
        # Check for duplicates by Email
        email = vals.get('email', '').strip()
        if email:
            existing = self.env['res.partner'].search([('email', '=', email)], limit=1)
            if existing:
                raise UserError(f'El correo {email} ya está registrado con {existing.name}.')
        
        # Check for duplicates by universal_id_number
        id_number = vals.get('universal_id_number', '').strip()
        if id_number:
            existing = self.env['res.partner'].search([('universal_id_number', '=', id_number)], limit=1)
            if existing:
                raise UserError(f'El número de documento {id_number} ya está registrado con {existing.name}.')

        # Standard Odoo create
        vals_to_create = vals.copy()
        vals_to_create.update({
            'customer_rank': 1,
            'supplier_rank': 1,
            'company_id': False, # Globalized
        })
        partner = self.env['res.partner'].sudo().create(vals_to_create)
        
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
        """Archives (deactivates) a partner from the POS UI."""
        partner = self.env['res.partner'].browse(partner_id)
        if partner.exists():
            partner.write({'active': False})
            return True
        return False

    def ubs_open_session(self, opening_balance, opening_balance_sec=0.0):
        """Opens the session with the specified opening balance in both currencies."""
        self.ensure_one()
        if self.state != 'opening_control':
            return {'error': 'La sesión no está en control de apertura.'}
        
        try:
            # Execute opening action first to avoid overwrite by Odoo's default cash carryover
            self.action_pos_session_open()
            
            # Formally write the user input
            self.write({
                'cash_register_balance_start': opening_balance,
                'ubs_cash_register_balance_start_sec': opening_balance_sec,
            })
            
            # Invalidate cache to ensure we get updated state
            self.invalidate_recordset(['state'])
            
            if self.state == 'opening_control':
                # Force transition if action didn't do it
                self.write({'state': 'opened'})
            
            return {'success': True, 'state': self.state}
        except Exception as e:
            import traceback
            import logging
            logging.getLogger(__name__).error("UBS POS INTERFACE OPEN ERROR: %s\n%s", str(e), traceback.format_exc())
            return {'error': str(e)}

    def ubs_cash_move(self, amount, reason, move_type):
        """
        Records a cash in or out movement.
        move_type: 'in' | 'out'
        """
        self.ensure_one()
        if self.state != 'opened':
            return {'error': 'La sesión debe estar abierta para registrar movimientos.'}

        actual_amount = abs(amount)

        try:
            # Odoo 19: use the standard try_cash_in_out method
            self.try_cash_in_out(move_type, actual_amount, reason, False, {})
            return {'success': True}
        except Exception as e:
            return {'error': str(e)}


    def ubs_close_session_details(self, closing_cash, notes, closing_cash_secondary=0):
        """Registers closing cash count and fully closes the POS session."""
        self.ensure_one()
        if self.state not in ('opened', 'closing_control'):
            return {'error': f'La sesión no puede cerrarse (estado: {self.state}).'}

        try:
            # 1. Register closing cash balance
            self.write({'cash_register_balance_end_real': closing_cash})

            # 2. Automatically withdraw the counted cash, so the next session starts at 0.00
            if closing_cash > 0:
                reason = "Retiro Automático por Cierre de Caja"
                # Using standard cash out method
                try:
                    self.try_cash_in_out('out', closing_cash, reason, False, {})
                except Exception as cash_out_err:
                    import logging
                    _logger = logging.getLogger(__name__)
                    _logger.warning("No se pudo realizar el retiro automático de efectivo: %s", cash_out_err)

            # 3. Transition to closing_control if still opened
            if self.state == 'opened':
                self.action_pos_session_closing_control()

            # 4. Validate and fully close the session
            #    _validate_session() posts journals and moves state to 'closed'
            if self.state != 'closed':
                self._validate_session()

            return {'success': True, 'state': self.state}
        except Exception as e:
            import traceback
            import logging
            logging.getLogger(__name__).error("UBS POS INTERFACE CLOSE ERROR: %s\n%s", str(e), traceback.format_exc())
            return {'error': str(e)}

    def ubs_get_closing_data(self):
        """Returns all data needed for the closing screen."""
        self.ensure_one()

        # Sales summary by payment method
        payments_data = self.env['pos.payment'].read_group(
            [('session_id', '=', self.id)],
            ['payment_method_id', 'amount'],
            ['payment_method_id']
        )

        payments_summary = []
        for p in payments_data:
            method = self.env['pos.payment.method'].browse(p['payment_method_id'][0])
            pm_currency = method.journal_id.currency_id or method.company_id.currency_id
            payments_summary.append({
                'method_name': method.name,
                'amount': p['amount'],
                'currency_symbol': pm_currency.symbol,
            })

        # Cash movements (in/out) during session
        cash_moves = []
        move_lines = self.env['account.bank.statement.line'].search([
            ('pos_session_id', '=', self.id),
        ])
        for line in move_lines:
            cash_moves.append({
                'name': line.payment_ref or line.narration or '—',
                'amount': line.amount,
            })

        # Expected cash = opening + cash sales + cash ins - cash outs
        cash_in_count = sum(m['amount'] for m in cash_moves if m['amount'] > 0)
        cash_out_count = sum(m['amount'] for m in cash_moves if m['amount'] < 0)

        cash_sales = next(
            (p['amount'] for p in payments_summary
             if 'efectivo' in p['method_name'].lower() or 'cash' in p['method_name'].lower()),
            0.0
        )

        expected_cash = (self.cash_register_balance_start or 0) + cash_sales + cash_in_count + cash_out_count

        return {
            'payments': payments_summary,
            'cash_moves': cash_moves,
            'orders_count': self.order_count,
            'opening_balance': self.cash_register_balance_start or 0,
            'expected_cash': expected_cash,
        }

    def ubs_get_cash_control_data(self):
        """Parameters needed for Opening and Cash Control."""
        self.ensure_one()
        
        # 🟢 Restrict user list:
        # 1. Use employees assigned to this POS if configured
        # 2. Otherwise use all users with 'Point of Sale / User' group
        user_domain = [('company_id', 'in', [self.company_id.id, False])]
        # Use hasattr for safety in case pos_hr is not installed/loaded correctly
        if hasattr(self.config_id, 'basic_employee_ids') and self.config_id.basic_employee_ids:
            auth_user_ids = self.config_id.basic_employee_ids.mapped('user_id').ids
            user_domain.append(('id', 'in', auth_user_ids))
        else:
            # Fallback to people in POS group
            pos_group = self.env.ref('point_of_sale.group_pos_user', raise_if_not_found=False)
            if pos_group:
                user_domain.append(('group_ids', 'in', [pos_group.id]))

        users = self.env['res.users'].sudo().search_read(
            user_domain,
            ['id', 'name']
        )

        default_cash = 0.0
        if self.config_id.cash_control and self.payment_method_ids.filtered('is_cash_count'):
             # Try to get previous closing balance or default
             default_cash = self.config_id.default_cash or 0.0

        return {
            'users': users,
            'state': self.state,
            'default_opening_cash': default_cash,
            'cash_control_enabled': self.config_id.cash_control,
            'current_user_id': self.env.user.id,
            'secondary_currency_id': self.config_id.secondary_currency_id.id if hasattr(self.config_id, 'secondary_currency_id') and self.config_id.secondary_currency_id else False,
        }

    @api.model
    def ubs_verify_pin(self, user_id, pin):
        """Validates the security PIN for a specific user from the POS."""
        if not pin:
            return {'success': False, 'error': 'PIN no proporcionado.'}
            
        user = self.env['res.users'].sudo().browse(int(user_id))
        if not user.exists():
            return {'success': False, 'error': 'Usuario no válido.'}
        
        # Check PIN (stored as string in res.users)
        if user.pin == str(pin):
            return {'success': True}
            
        return {'success': False, 'error': 'PIN incorrecto. Por favor verifique.'}

    def ubs_get_orders_for_refund(self, query):
        """Searches for closed orders to be refunded."""
        domain = [('state', 'in', ['paid', 'done', 'invoiced'])]
        if query:
            domain += ['|', ('pos_reference', 'ilike', query), ('partner_id.name', 'ilike', query)]
        
        orders = self.env['pos.order'].search_read(
            domain,
            fields=['id', 'pos_reference', 'partner_id', 'date_order', 'amount_total', 'currency_id'],
            limit=20,
            order='date_order desc'
        )
        
        # Format for frontend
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

    def ubs_get_order_details(self, order_id):
        """Fetches detailed lines for a specific order for refunding."""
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
            'pricelist_id': order.pricelist_id.id,
            'lines': lines,
        }

