# -*- coding: utf-8 -*-

from odoo import http, _

from odoo.http import request

import logging



_logger = logging.getLogger(__name__)



class UbsMegaPwaController(http.Controller):



    # ─────────────────────────────────────────────────────────────────────────

    # PUNTOS DE ENTRADA (RENDER)

    # ─────────────────────────────────────────────────────────────────────────



    @http.route('/mega_pwa/app', type='http', auth='public', website=True, sitemap=False)

    def render_pwa_app(self, **kwargs):

        """

        Renderiza la vista SPA del Portal Móvil para Vendedores.

        """

        return request.render('ubs_mega_pwa.index', {})



    # ─────────────────────────────────────────────────────────────────────────

    # API: AUTENTICACIÓN

    # ─────────────────────────────────────────────────────────────────────────



    @http.route('/mega_pwa/api/auth', type='json', auth='public', methods=['POST'], csrf=False)

    def authenticate(self, code):

        vendedor = request.env['ubs.mega.vendedor'].sudo().search([

            ('x_unique_code', '=', code), 

            ('active', '=', True)

        ], limit=1)

        

        if not vendedor:

            return {'error': _('Código de acceso inválido o vendedor inactivo.')}

            

        company = vendedor.company_id

        pos_config = request.env['pos.config'].sudo().search([('company_id', '=', company.id)], limit=1)

        

        secondary_currency = None

        if pos_config and pos_config.secondary_currency_id:

            secondary_currency = {

                'id': pos_config.secondary_currency_id.id,

                'symbol': pos_config.secondary_currency_id.symbol,

                'rate': pos_config.secondary_currency_rate,

                'name': pos_config.secondary_currency_id.name,

            }



        third_currency = None

        if pos_config and pos_config.third_currency_id:

            third_currency = {

                'id': pos_config.third_currency_id.id,

                'symbol': pos_config.third_currency_id.symbol,

                'rate': pos_config.third_currency_rate,

                'name': pos_config.third_currency_id.name,

            }



        return {

            'success': True,

            'vendedor': {

                'id': vendedor.id,

                'name': vendedor.name,

            },

            'company': {

                'id': company.id,

                'name': company.name,

                'currency_id': company.currency_id.id,

                'currency_symbol': company.currency_id.symbol,

                'secondary_currency': secondary_currency,
                'third_currency': third_currency,
                'labels': {
                    'base': pos_config.ubs_ptype_base_label if pos_config else 'Base',
                    'sec': pos_config.ubs_ptype_sec_label if pos_config else 'Secundaria',
                    'third': pos_config.ubs_ptype_third_label if pos_config else 'Referencia',
                }

            }

        }

    # -------------------------------------------------------------------------
    # API: CLIENTES Y DEUDAS
    # -------------------------------------------------------------------------

    @http.route('/mega_pwa/api/customers', type='json', auth='public', methods=['POST'], csrf=False)
    def get_customers(self, company_id, search_term=''):
        domain = [('active', '=', True), '|', ('company_id', '=', company_id), ('company_id', '=', False)]
        if search_term and search_term != '':
            domain += ['|', '|', ('name', 'ilike', search_term), ('vat', 'ilike', search_term), ('phone', 'ilike', search_term)]
        
        partners = request.env['res.partner'].sudo().search(domain, order='create_date desc', limit=50)
        
        result = []
        for p in partners:
            # Obtener deuda (Cuentas por cobrar)
            deuda = p.credit if hasattr(p, 'credit') else 0.0
            
            result.append({
                'id': p.id,
                'name': p.name,
                'email': p.email,
                'mobile': p.phone or p.vat,
                'deuda': deuda,
                'vat': p.vat,
            })
        return {'success': True, 'customers': result}

    @http.route('/mega_pwa/api/customer/create', type='json', auth='public', methods=['POST'], csrf=False)
    def create_customer(self, vals):
        try:
            partner = request.env['res.partner'].sudo().create({
                'name': vals.get('name'),
                'email': vals.get('email'),
                'vat': vals.get('vat'), 
                'phone': vals.get('phone'), 
                'company_id': vals.get('company_id', False),
                'customer_rank': 1,
            })
            return {'success': True, 'partner_id': partner.id, 'name': partner.name, 'vat': partner.vat}
        except Exception as e:
            return {'error': str(e)}

    # -------------------------------------------------------------------------
    # API: CATLOGO Y STOCK
    # -------------------------------------------------------------------------

    @http.route('/mega_pwa/api/catalog', type='json', auth='public', methods=['POST'], csrf=False)
    def get_catalog(self, company_id, partner_id=None, last_sync_date=None):
        company = request.env['res.company'].sudo().browse(company_id)
        
        # 1. Obtener lista de precios (Nivelando con POS_Session)
        pricelist = False
        if partner_id:
            partner = request.env['res.partner'].sudo().browse(partner_id)
            if partner.exists():
                pricelist = partner.property_product_pricelist

        if not pricelist:
            # Buscar lista 'Nacional' como prioridad (Parity Logic)
            pricelist = request.env['product.pricelist'].sudo().search([
                ('name', 'ilike', 'nacional'),
                ('company_id', 'in', [company.id, False])
            ], limit=1)

        if not pricelist:
            pos_config = request.env['pos.config'].sudo().search([('company_id', '=', company.id)], limit=1)
            if pos_config and pos_config.pricelist_id:
                pricelist = pos_config.pricelist_id

        if not pricelist:
            pricelist = request.env['product.pricelist'].sudo().with_company(company).search([], limit=1)

        print(f"!!! PWA Catalog Debug: Company {company.name} ({company.id}) using Pricelist {pricelist.name if pricelist else 'NONE'}")

        # 2. Obtener productos y stock
        domain = [('sale_ok', '=', True), ('available_in_pos', '=', True), ('type', 'in', ['product', 'consu', 'storable'])]
        if last_sync_date:
            domain.append(('write_date', '>', last_sync_date))
            
        products = request.env['product.product'].sudo().with_company(company).search(domain)
        print(f"!!! PWA Catalog Debug: Found {len(products)} products to sync")
        
        catalog = []
        for p in products:
            # Precio base (fallback absoluto y explícito para Odoo 17/18/19)
            base_price = p.lst_price or p.product_tmpl_id.list_price or 0.0
            price_rules = []
            final_price = base_price

            _logger.info("PWA Processing Product: %s | Base Price: %s", p.name, base_price)

            if pricelist:
                try:
                    # Intento de cálculo con lista de precios
                    uom_id = p.uom_id.id if p.uom_id else p.product_tmpl_id.uom_id.id
                    computed_price = pricelist._get_product_price(p, 1.0, uom_id=uom_id)
                    
                    if computed_price:
                        final_price = computed_price
                        _logger.info("PWA Computed Price (Pricelist %s): %s", pricelist.name, final_price)
                    else:
                        _logger.warning("PWA Sync: Pricelist %s returned 0 for %s, using template list_price %s", 
                                        pricelist.name, p.name, base_price)
                        final_price = base_price
                    
                    items = request.env['product.pricelist.item'].sudo().search([
                        ('pricelist_id', '=', pricelist.id),
                        '|', '|',
                        ('product_id', '=', p.id),
                        ('product_tmpl_id', '=', p.product_tmpl_id.id),
                        ('categ_id', '=', p.categ_id.id),
                        ('min_quantity', '>', 0)
                    ], order='min_quantity asc')
                    
                    for item in items:
                        rule_price = pricelist._get_product_price(p, item.min_quantity, uom_id=uom_id) or base_price
                        price_rules.append({
                            'min_qty': item.min_quantity,
                            'price': rule_price
                        })
                except Exception as e:
                    _logger.error("PWA Price Computation Crash for %s: %s. Using list_price.", p.name, str(e))
                    final_price = base_price
            # Stock detallado por ubicación (reutilizando la lógica de POS)
            quants = request.env['stock.quant'].sudo().search([
                ('product_id', '=', p.id),
                ('location_id.usage', '=', 'internal'),
            ])
            
            locations = []
            for q in quants:
                if q.quantity > 0:
                    loc_name = f"{q.location_id.warehouse_id.name or 'Gral'} / {q.location_id.name}"
                    locations.append({
                        'location': loc_name,
                        'qty': q.quantity
                    })

            catalog.append({
                'id': p.id,
                'name': p.name,
                'default_code': p.default_code,
                'barcode': p.barcode,
                'price': final_price,
                'price_rules': price_rules,
                'qty_available': p.qty_available,
                'locations': locations,
                'image_url': f'/web/image/product.product/{p.id}/image_128',
                'write_date': p.write_date.strftime('%Y-%m-%d %H:%M:%S') if p.write_date else False,
                'ubs_pricing_type': p.ubs_pricing_type if hasattr(p, 'ubs_pricing_type') else 'national',
            })

        return {'success': True, 'catalog': catalog}

    # -------------------------------------------------------------------------
    # API: ENVO DE PEDIDO (PREVENTA)
    # -------------------------------------------------------------------------

    @http.route('/mega_pwa/api/order/submit', type='json', auth='public', methods=['POST'], csrf=False)
    def submit_order(self, vendedor_id=None, partner_id=None, lines=None, **kwargs):
        try:
            if not vendedor_id or not partner_id or not lines:
                return {'error': 'Datos incompletos para procesar el pedido.'}

            vendedor = request.env['ubs.mega.vendedor'].sudo().browse(vendedor_id)
            if not vendedor.exists():
                return {'error': 'Vendedor no encontrado.'}
                
            company = vendedor.company_id
            
            order_vals = {
                'partner_id': partner_id,
                'user_id': vendedor.user_id.id,
                'company_id': company.id,
                'order_line': [],
                'state': 'draft',
                'origin': 'Portal PWA',
                'note': 'Generado desde UBS PWA App (Vendedor: %s).' % vendedor.name,
            }

            for line in lines:
                order_vals['order_line'].append((0, 0, {
                    'product_id': line.get('product_id'),
                    'product_uom_qty': line.get('qty'),
                    'price_unit': line.get('price_unit'),
                }))

            order = request.env['sale.order'].sudo().with_company(company).create(order_vals)
            return {'success': True, 'order_name': order.name, 'order_id': order.id}
        except Exception as e:
            _logger.error("Error al enviar pedido PWA: %s", str(e))
            return {'error': str(e)}

    # -------------------------------------------------------------------------
    # API: REPORTES Y AUDITORÍA
    # -------------------------------------------------------------------------

    @http.route('/mega_pwa/api/reports', type='json', auth='public', methods=['POST'], csrf=False)
    def get_reports(self, report_type, company_id, vendedor_id=None, filters=None, **kwargs):
        try:
            company = request.env['res.company'].sudo().browse(company_id)
            vendedor = request.env['ubs.mega.vendedor'].sudo().browse(vendedor_id) if vendedor_id else None
            
            if report_type == 'sales_summary':
                return self._report_sales_summary(company, vendedor, filters)
            elif report_type == 'payments':
                return self._report_payments(company, vendedor, filters)
            elif report_type == 'search_payment':
                return self._search_payment_by_ref(company, filters.get('reference'))
            elif report_type == 'top_products':
                return self._report_top_products(company, vendedor)
            elif report_type == 'sessions':
                return self._report_sessions(company)
            elif report_type == 'traceability':
                return self._report_traceability(company, vendedor)
                
            return {'error': 'Tipo de reporte no soportado.'}
        except Exception as e:
            _logger.error("Error en reporte PWA (%s): %s", report_type, str(e))
            return {'error': str(e)}

    def _report_sales_summary(self, company, vendedor, filters):
        # Tomamos pedidos de venta (sale.order) y pedidos POS (pos.order)
        domain = [('company_id', '=', company.id), ('state', 'not in', ['draft', 'cancel'])]
        if vendedor and vendedor.user_id:
            domain.append(('user_id', '=', vendedor.user_id.id))
            
        orders = request.env['pos.order'].sudo().search(domain, limit=100, order='date_order desc')
        
        result = []
        for o in orders:
            result.append({
                'name': o.name,
                'date': o.date_order.strftime('%Y-%m-%d %H:%M'),
                'partner': o.partner_id.name,
                'total': o.amount_total,
                'state': o.state,
                'type': 'POS'
            })
        return {'success': True, 'data': result}

    def _report_payments(self, company, vendedor, filters):
        domain = [('company_id', '=', company.id)]
        # Buscamos pagos en sesiones de hoy/activas vinculadas al vendedor si aplica
        orders = request.env['pos.order'].sudo().search(domain, limit=200)
        
        result = []
        for order in orders:
            for payment in order.payment_ids:
                result.append({
                    'order': order.name,
                    'method': payment.payment_method_id.name,
                    'amount': payment.amount,
                    'ref': payment.transaction_id or 'N/A',
                    'partner': order.partner_id.name,
                    'date': payment.create_date.strftime('%H:%M')
                })
        return {'success': True, 'data': result}

    def _search_payment_by_ref(self, company, ref):
        if not ref: return {'error': 'Referencia vacía'}
        payments = request.env['pos.payment'].sudo().search([
            ('company_id', '=', company.id),
            '|', ('transaction_id', 'ilike', ref), ('note', 'ilike', ref)
        ], limit=20)
        
        result = []
        for p in payments:
            result.append({
                'order': p.pos_order_id.name,
                'amount': p.amount,
                'method': p.payment_method_id.name,
                'partner': p.pos_order_id.partner_id.name,
                'date': p.create_date.strftime('%Y-%m-%d %H:%M'),
                'ref': p.transaction_id
            })
        return {'success': True, 'data': result}

    def _report_top_products(self, company, vendedor):
        # Simplificado: ultimos pedidos
        query = """
            SELECT p.name_get as name, SUM(l.qty) as qty 
            FROM pos_order_line l
            JOIN product_product p ON l.product_id = p.id
            JOIN pos_order o ON l.order_id = o.id
            WHERE o.company_id = %s
            GROUP BY p.name_get
            ORDER BY qty DESC LIMIT 10
        """
        # Nota: name_get puede variar segun version, en Odoo 19 es display_name o se saca del template
        # Usaremos ORM para mayor compatibilidad
        domain = [('company_id', '=', company.id)]
        lines = request.env['pos.order.line'].sudo().search(domain, limit=500)
        counts = {}
        for l in lines:
            name = l.product_id.display_name
            counts[name] = counts.get(name, 0) + l.qty
            
        sorted_top = sorted(counts.items(), key=lambda x: x[1], reverse=True)[:10]
        return {'success': True, 'data': [{'name': k, 'qty': v} for k, v in sorted_top]}

    def _report_sessions(self, company):
        sessions = request.env['pos.session'].sudo().search([
            ('company_id', '=', company.id)
        ], limit=10, order='start_at desc')
        
        result = []
        for s in sessions:
            result.append({
                'name': s.name,
                'config': s.config_id.name,
                'state': s.state,
                'start': s.start_at.strftime('%Y-%m-%d %H:%M') if s.start_at else '',
                'total': s.total_payments_amount
            })
        return {'success': True, 'data': result}

    def _report_traceability(self, company, vendedor):
        # Trazabilidad: Sale Order (PWA) -> POS Order
        # En Odoo 19, al cargar un SO en POS, se suele guardar la referencia en pos.order
        # Buscamos Sale Orders con origen PWA
        pwa_orders = request.env['sale.order'].sudo().search([
            ('company_id', '=', company.id),
            ('origin', 'ilike', 'Portal PWA')
        ], limit=50, order='create_date desc')
        
        result = []
        for so in pwa_orders:
            # Intentar encontrar el POS order vinculado (por referencia de nombre o nota)
            pos_order = request.env['pos.order'].sudo().search([
                ('company_id', '=', company.id),
                '|', ('name', 'ilike', so.name), ('note', 'ilike', so.name)
            ], limit=1)
            
            alert = False
            audit_log = []
            
            if pos_order:
                # Verificar si faltan lineas o cambiaron precios
                so_lines = {l.product_id.id: l.product_uom_qty for l in so.order_line}
                pos_lines = {l.product_id.id: l.qty for l in pos_order.lines}
                
                for pid, qty in so_lines.items():
                    if pid not in pos_lines:
                        alert = True
                        audit_log.append(f"Producto eliminado: {request.env['product.product'].sudo().browse(pid).display_name}")
                    elif pos_lines[pid] < qty:
                        alert = True
                        audit_log.append(f"Cantidad reducida en {qty - pos_lines[pid]} uds para {request.env['product.product'].sudo().browse(pid).display_name}")
            
            result.append({
                'pwa_name': so.name,
                'pos_name': pos_order.name if pos_order else 'PENDIENTE',
                'customer': so.partner_id.name,
                'total_pwa': so.amount_total,
                'total_pos': pos_order.amount_total if pos_order else 0,
                'alert': alert,
                'audit_log': audit_log
            })
        return {'success': True, 'data': result}

