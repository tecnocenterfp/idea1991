# -*- coding: utf-8 -*-

from odoo import http, _, fields

from odoo.http import request
import logging
import os
import json



_logger = logging.getLogger(__name__)



class UbsMegaPwaController(http.Controller):



    # ─────────────────────────────────────────────────────────────────────────

    # PUNTOS DE ENTRADA (RENDER)

    # ─────────────────────────────────────────────────────────────────────────



    @http.route('/mega_pwa/app', type='http', auth='public')
    def render_pwa_app(self, **kwargs):
        """
        Renderiza la vista SPA del Portal Móvil para Vendedores.
        """
        return request.render('ubs_mega_pwa.index', {})

    @http.route('/mega_pwa/service_worker', type='http', auth='none')
    def service_worker(self):
        """
        Sirve el Service Worker con los headers correctos para el scope de la PWA.
        """
        try:
            # Construir ruta absoluta para evitar errores de Odoo path resolution
            current_dir = os.path.dirname(__file__)
            sw_path = os.path.abspath(os.path.join(current_dir, '../static/src/app/service-worker.js'))
            
            if not os.path.exists(sw_path):
                _logger.error("PWA: Service Worker file NOT FOUND at %s", sw_path)
                return request.make_response("// SW Not Found", [('Content-Type', 'application/javascript')])

            with open(sw_path, 'r', encoding='utf-8') as f:
                sw_content = f.read()
            
            return request.make_response(sw_content, [
                ('Content-Type', 'application/javascript'),
                ('Service-Worker-Allowed', '/mega_pwa/')
            ])
        except Exception as e:
            _logger.error("PWA: Error serving Service Worker: %s", str(e))
            return request.make_response("// SW Error", [('Content-Type', 'application/javascript')])

    @http.route('/mega_pwa/manifest', type='http', auth='none', methods=['GET'], csrf=False)
    def manifest(self, db=None, **kwargs):
        """
        Genera el manifest.json dinámicamente basado en la configuración.
        """
        if db:
            request.update_env(user=None, context=None, su=True) # Switch to sudo env for public
            # But wait, we need to bind to the specific registry
            from odoo.api import Environment
            from odoo.modules.registry import Registry
            try:
                registry = Registry(db)
                with registry.cursor() as cr:
                    env = Environment(cr, odoo.SUPERUSER_ID, {})
                    company = env['res.company'].search([], limit=1)
                    pos_config = env['pos.config'].search([
                        ('company_id', '=', company.id),
                        ('ubs_mega_enabled', '=', True)
                    ], limit=1)
                    
                    name = "UBS MEGA PWA"
                    short_name = "UBS MEGA"
                    if pos_config:
                        name = f"PWA - {company.name}"
                        short_name = company.name[:12]

                    manifest_data = {
                        "name": name,
                        "short_name": short_name,
                        "description": "Portal Móvil de Ventas UBS MEGA",
                        "start_url": "/mega_pwa/app?db=%s" % db,
                        "display": "standalone",
                        "background_color": "#ffffff",
                        "theme_color": "#2563eb",
                        "icons": [
                            {
                                "src": "/web/image/res.company/%s/logo/192x192" % company.id,
                                "sizes": "192x192",
                                "type": "image/png",
                                "purpose": "any maskable"
                            }
                        ]
                    }
                    return request.make_response(
                        json.dumps(manifest_data),
                        [('Content-Type', 'application/manifest+json')]
                    )
            except Exception as e:
                _logger.error("PWA Manifest Error: %s", str(e))
        
        # Fallback static/generic manifest
        return request.make_response(
            json.dumps({"name": "UBS MEGA PWA", "short_name": "UBS MEGA"}),
            [('Content-Type', 'application/manifest+json')]
        )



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
        
        # 1. Buscar Pos Config (Priorizar la que tenga el nombre 'Caja' o 'Main' o la de la compañía)
        pos_config = request.env['pos.config'].sudo().search([
            ('company_id', '=', company.id),
            ('ubs_mega_enabled', '=', True)
        ], limit=1, order='id asc')
        
        if not pos_config:
            pos_config = request.env['pos.config'].sudo().search([('company_id', '=', company.id)], limit=1)

        _logger.error("!!! PWA AUTH !!! User: %s | Company: %s | Config Used: %s (ID: %s)", 
                      vendedor.name, company.name, pos_config.name if pos_config else 'NONE', pos_config.id if pos_config else '0')
        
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
            n_third_rate = pos_config.third_currency_rate
            nacional_pl = request.env['product.pricelist'].sudo().search([('name', 'ilike', 'nacional'), ('company_id', 'in', [company.id, False])], limit=1)
            if nacional_pl:
                bcv_curr = request.env['res.currency'].sudo().search([('name', '=', 'BCV')], limit=1)
                target_third = bcv_curr if bcv_curr else pos_config.third_currency_id
                n_third_rate = company.currency_id.with_context(ubs_use_original_rate=True)._convert(
                    1.0, target_third, company, fields.Date.today()
                )

            third_currency = {
                'id': pos_config.third_currency_id.id,
                'symbol': pos_config.third_currency_id.symbol,
                'rate': pos_config.third_currency_rate,
                'nacional_rate': n_third_rate,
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
                },
                'settings': {
                    'force_nacional_1to1': pos_config.ubs_pwa_force_nacional_1to1 if pos_config else True,
                    'require_customer': pos_config.ubs_pwa_require_customer if pos_config else True,
                    'show_margin': pos_config.ubs_pwa_show_margin if pos_config else False,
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
        try:
            company = request.env['res.company'].sudo().browse(company_id)
            
            # 1. Obtener Config (Priorización estricta por compañía y flag)
            # Forzamos sudo() y buscamos específicamente la que tenga el flag ON
            pos_config = request.env['pos.config'].sudo().search([
                ('company_id', '=', company.id),
                ('ubs_mega_enabled', '=', True),
                ('ubs_pwa_force_nacional_1to1', '=', True)
            ], limit=1, order='id desc')

            if not pos_config:
                pos_config = request.env['pos.config'].sudo().search([
                    ('company_id', '=', company.id),
                    ('ubs_mega_enabled', '=', True)
                ], limit=1, order='id desc')

            force_1to1 = pos_config.ubs_pwa_force_nacional_1to1 if pos_config else True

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

            if not pricelist and pos_config:
                pricelist = pos_config.pricelist_id

            if not pricelist:
                pricelist = request.env['product.pricelist'].sudo().with_company(company).search([], limit=1)

            # Buscar SIEMPRE la lista Nacional para evaluar paridad 1:1 independiente de la lista asignada al cliente
            nacional_pricelist = request.env['product.pricelist'].sudo().search([
                ('name', 'ilike', 'nacional'),
                ('company_id', 'in', [company.id, False])
            ], limit=1)

            _logger.error("!!! PWA FINAL DEBUG !!! Comp: %s | Config: %s | 1to1_Val: %s | PL: %s | Nac_PL: %s", 
                        company.name, pos_config.name if pos_config else 'NONE', force_1to1, pricelist.name if pricelist else 'NONE', nacional_pricelist.name if nacional_pricelist else 'NONE')

            # 2. Obtener productos
            domain = [('sale_ok', '=', True), ('available_in_pos', '=', True), ('type', 'in', ['product', 'consu', 'storable'])]
            products = request.env['product.product'].sudo().with_company(company).search(domain)
            
            # Obtener todas las reglas aplicables para detectar exclusividad
            today = fields.Date.today()
            all_pricelists = request.env['product.pricelist'].sudo().search([('company_id', 'in', [company.id, False])])
            all_items = request.env['product.pricelist.item'].sudo().search([
                ('pricelist_id', 'in', all_pricelists.ids),
                '|', ('date_start', '=', False), ('date_start', '<=', today),
                '|', ('date_end', '=', False), ('date_end', '>=', today),
            ])

            catalog = []
            for p in products:
                # Detectar si es Nacional por regla específica en cualquier lista 'Nacional'
                is_nacional = False
                relevant_items = all_items.filtered(lambda i: 
                    (i.applied_on == '3_global') or
                    (i.applied_on == '2_product_category' and str(i.categ_id.id) in (p.categ_id.parent_path or '').split('/')) or
                    (i.applied_on == '1_product' and i.product_tmpl_id.id == p.product_tmpl_id.id) or
                    (i.applied_on == '0_product_variant' and i.product_id.id == p.id)
                )
                
                # El producto es nacional si tiene una regla NO global en una lista 'Nacional'
                nac_specific_items = relevant_items.filtered(lambda i: 'nacional' in (i.pricelist_id.name or '').lower() and i.applied_on != '3_global')
                if nac_specific_items:
                    is_nacional = True
                
                # Determinar qué lista de precios usar para las escalas
                # Si es nacional, preferimos las reglas de la lista nacional
                target_pl = pricelist
                if is_nacional:
                    target_pl = nac_specific_items[0].pricelist_id

                base_price = p.lst_price or p.product_tmpl_id.list_price or 0.0
                price_rules = []
                final_price = base_price

                if target_pl:
                    try:
                        uom_id = p.uom_id.id if p.uom_id else p.product_tmpl_id.uom_id.id
                        final_price = target_pl._get_product_price(p, 1.0, uom_id=uom_id) or base_price
                        
                        # Escalas de la lista seleccionada
                        items = relevant_items.filtered(lambda i: i.pricelist_id.id == target_pl.id and i.min_quantity > 0).sorted('min_quantity')
                        
                        seen_qtys = set()
                        for item in items:
                            qty = round(float(item.min_quantity), 2)
                            if qty in seen_qtys: continue
                            seen_qtys.add(qty)
                            
                            rule_price = target_pl._get_product_price(p, item.min_quantity, uom_id=uom_id) or base_price
                            price_rules.append({
                                'min_qty': qty,
                                'price': rule_price,
                                'is_nacional': is_nacional
                            })
                    except Exception as e:
                        _logger.error("!!! PWA Compute Error !!! %s: %s", p.name, str(e))
                        final_price = base_price

                # Stock por ubicación
                quants = request.env['stock.quant'].sudo().search([
                    ('product_id', '=', p.id),
                    ('location_id.usage', '=', 'internal'),
                ])
                locations = [{'location': f"{q.location_id.warehouse_id.name or 'Gral'} / {q.location_id.name}", 'qty': q.quantity} for q in quants if q.quantity > 0]

                catalog.append({
                    'id': p.id,
                    'name': p.name,
                    'default_code': p.default_code,
                    'barcode': p.barcode,
                    'price': final_price,
                    'is_nacional': is_nacional,
                    'price_rules': price_rules,
                    'qty_available': p.qty_available,
                    'locations': locations,
                    'image_url': f'/web/image/product.product/{p.id}/image_128',
                    'write_date': p.write_date.strftime('%Y-%m-%d %H:%M:%S') if p.write_date else False,
                    'ubs_pricing_type': 'national' if is_nacional else 'imported',
                    'cost': p.standard_price if (pos_config and pos_config.ubs_pwa_show_margin) else 0.0
                })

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
                n_third_rate = pos_config.third_currency_rate
                if nacional_pricelist:
                    bcv_curr = request.env['res.currency'].sudo().search([('name', '=', 'BCV')], limit=1)
                    target_third = bcv_curr if bcv_curr else pos_config.third_currency_id
                    n_third_rate = company.currency_id.with_context(ubs_use_original_rate=True)._convert(
                        1.0, target_third, company, fields.Date.today()
                    )

                third_currency = {
                    'id': pos_config.third_currency_id.id,
                    'symbol': pos_config.third_currency_id.symbol,
                    'rate': pos_config.third_currency_rate,
                    'nacional_rate': n_third_rate,
                    'name': pos_config.third_currency_id.name,
                }

            return {
                'success': True, 
                'catalog': catalog,
                'settings': {
                    'force_nacional_1to1': pos_config.ubs_pwa_force_nacional_1to1 if pos_config else True,
                    'require_customer': pos_config.ubs_pwa_require_customer if pos_config else True,
                    'show_margin': pos_config.ubs_pwa_show_margin if pos_config else False,
                },
                'secondary_currency': secondary_currency,
                'third_currency': third_currency
            }
        except Exception as e:
            _logger.error("!!! PWA FATAL CATALOG ERROR !!! %s", str(e))
            return {'success': False, 'error': str(e)}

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
            
            # Find Nacional pricelist to ensure proper price context (avoid partner-pricelist recomputation)
            nacional_pl = request.env['product.pricelist'].sudo().search([
                ('name', 'ilike', 'Nacional'),
                ('company_id', 'in', [company.id, False])
            ], limit=1)

            order_vals = {
                'partner_id': partner_id,
                'user_id': vendedor.user_id.id,
                'company_id': company.id,
                'order_line': [],
                'state': 'draft',
                'origin': 'Portal PWA',
                'note': 'Generado desde UBS PWA App (Vendedor: %s).' % vendedor.name,
            }
            
            if nacional_pl:
                order_vals['pricelist_id'] = nacional_pl.id

            for line in lines:
                order_vals['order_line'].append((0, 0, {
                    'product_id': line.get('product_id'),
                    'product_uom_qty': line.get('qty'),
                    'price_unit': line.get('price_unit'),
                }))

            order = request.env['sale.order'].sudo().with_company(company).create(order_vals)
            
            # PRICE LOCK: After creation, Odoo may have recomputed price_unit from the pricelist.
            # We write the original PWA price back to ensure fidelity.
            for order_line, line_data in zip(order.order_line, lines):
                pwa_price = line_data.get('price_unit')
                if pwa_price is not None and abs(order_line.price_unit - pwa_price) > 0.01:
                    order_line.sudo().write({'price_unit': pwa_price})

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

