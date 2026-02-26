# -*- coding: utf-8 -*-
from odoo import http, _
from odoo.http import request
import json
import logging

_logger = logging.getLogger(__name__)

class UbsPortalController(http.Controller):
    _logger = logging.getLogger(__name__)

    @http.route('/ubs_portal/pwa', type='http', auth='public', website=True, sitemap=False)
    def render_pwa(self, **kwargs):
        """
        Renderiza la entrada principal de la PWA inyectando los assets de Odoo.
        """
        return request.render('ubs_pos_ultra_portal.ubs_portal_index', {})

    @http.route('/ubs_portal/auth', type='json', auth='public', methods=['POST'], csrf=False)
    def authenticate_vendedor(self, code):
        """
        Autentica a un vendedor usando su código único de 6 dígitos.
        """
        vendedor = request.env['ubs.vendedor'].sudo().search([('x_unique_code', '=', code), ('active', '=', True)], limit=1)
        if not vendedor:
            return {'error': _('Código de acceso inválido o vendedor inactivo.')}
        
        # En un entorno real, podríamos generar un token JWT o usar la sesión de Odoo.
        # Para simplificar en esta fase, devolvemos la información del vendedor y su empresa.
        company = vendedor.company_id
        
        # Obtener configuración de Bimoneda del primer POS configurado para esta empresa
        pos_config = request.env['pos.config'].sudo().search([('company_id', '=', company.id)], limit=1)
        secondary_currency = None
        if pos_config and pos_config.secondary_currency_id:
            secondary_currency = {
                'id': pos_config.secondary_currency_id.id,
                'symbol': pos_config.secondary_currency_id.symbol,
                'rate': pos_config.secondary_currency_rate,
                'name': pos_config.secondary_currency_id.name,
            }

        return {
            'success': True,
            'vendedor': {
                'id': vendedor.id,
                'name': vendedor.name,
                'user_id': vendedor.user_id.id,
            },
            'company': {
                'id': company.id,
                'name': company.name,
                'currency_id': company.currency_id.id,
                'currency_symbol': company.currency_id.symbol,
                'secondary_currency': secondary_currency,
            }
        }

    @http.route('/ubs_portal/catalog', type='json', auth='public', methods=['POST'], csrf=False)
    def get_catalog(self, company_id):
        """
        Obtiene el catálogo de productos con stock y precios para una empresa específica.
        """
        # Cambiamos el contexto a la empresa solicitada
        company = request.env['res.company'].sudo().browse(company_id)
        if not company.exists():
            return {'error': _('Empresa no válida.')}

        # Búsqueda de productos storable/consu con stock disponible
        # NOTA: En Odoo 19 el tipo es 'consu', 'service', 'storable'
        _logger.info("UBS Portal: Buscando catálogo para empresa %s (%s)", company.id, company.name)
        
        domain = [
            ('sale_ok', '=', True),
            ('type', 'in', ['product', 'consu', 'storable']),
        ]
        
        # Para debug, mostramos todos los que se pueden vender
        products = request.env['product.product'].sudo().with_company(company).search(domain)
        _logger.info("UBS Portal: Productos encontrados (total sale_ok): %s", len(products))

        catalog = []
        for p in products:
            catalog.append({
                'id': p.id,
                'name': p.name,
                'default_code': p.default_code,
                'lst_price': p.lst_price,
                'qty_available': p.qty_available,
                'image_url': f'/ubs_portal/image/{p.id}',
                'uom': p.uom_id.name,
                'categ_id': p.categ_id.id,
                'pos_categ_ids': p.pos_categ_ids.ids,
            })

        return {'success': True, 'products': catalog}

    @http.route('/ubs_portal/prices', type='json', auth='public', methods=['POST'], csrf=False)
    def get_product_prices(self, company_id, product_ids, partner_id=None):
        """
        Calcula precios para una lista de productos en base a la lista de precios asignada al cliente o POS.
        """
        company = request.env['res.company'].sudo().browse(company_id)
        
        pricelist = False
        if partner_id:
            partner = request.env['res.partner'].sudo().browse(partner_id)
            if partner.exists():
                pricelist = partner.property_product_pricelist

        if not pricelist:
            pos_config = request.env['pos.config'].sudo().search([('company_id', '=', company.id)], limit=1)
            if pos_config:
                pricelist = pos_config.pricelist_id

        if not pricelist:
            pricelist = request.env['product.pricelist'].sudo().with_company(company).search([], limit=1)
            
        pricelists = [pricelist] if pricelist else []
        products = request.env['product.product'].sudo().browse(product_ids)
        
        price_matrix = {}
        for p in products:
            price_matrix[p.id] = {
                'base_price': p.lst_price,
                'lists': []
            }
            for pl in pricelists:
                # Obtenemos el precio para cantidad 1 y evaluamos reglas de volumen
                price = pl._get_product_price(p, 1)
                
                # Buscar reglas de volumen específicamente
                items = request.env['product.pricelist.item'].sudo().search([
                    ('pricelist_id', '=', pl.id),
                    '|', '|',
                    ('product_id', '=', p.id),
                    ('product_tmpl_id', '=', p.product_tmpl_id.id),
                    ('categ_id', '=', p.categ_id.id),
                    ('min_quantity', '>', 0)
                ], order='min_quantity asc')
                
                rules = []
                for item in items:
                    rules.append({
                        'min_qty': item.min_quantity,
                        'price': pl._get_product_price(p, item.min_quantity)
                    })

                price_matrix[p.id]['lists'].append({
                    'id': pl.id,
                    'name': pl.name,
                    'price': price,
                    'rules': rules
                })

        return {'success': True, 'prices': price_matrix}

    @http.route('/ubs_portal/stock_multi', type='json', auth='public', methods=['POST'], csrf=False)
    def get_stock_multi(self, product_id):
        """
        Consulta stock detallado por empresa del grupo.
        """
        product = request.env['product.product'].sudo().browse(product_id)
        companies = request.env['res.company'].sudo().search([])
        
        stock_data = []
        for comp in companies:
            qty = product.with_company(comp).qty_available
            stock_data.append({
                'company_name': comp.name,
                'qty': qty
            })
        
        return {'success': True, 'stock': stock_data}

    @http.route('/ubs_portal/get_customers', type='json', auth='public', methods=['POST'], csrf=False)
    def get_customers(self, company_id, search_term=''):
        """
        Busca clientes existentes por nombre, móvil o email.
        Globalizado: Busca en todas las compañías.
        Si search_term es vacío o 'all', devuelve los últimos 50.
        """
        domain = [('active', '=', True)]
        if search_term and search_term != 'all':
            domain += ['|', '|', ('name', 'ilike', search_term), ('vat', 'ilike', search_term), ('phone', 'ilike', search_term)]
        
        # Order by create_date desc to get the most recent ones if no search term
        partners = request.env['res.partner'].sudo().search(domain, order='create_date desc', limit=50)
        result = []
        for p in partners:
            result.append({
                'id': p.id,
                'name': p.name,
                'email': p.email,
                'mobile': p.phone or p.vat,
            })
        return {'success': True, 'customers': result}

    @http.route('/ubs_portal/create_customer', type='json', auth='public', methods=['POST'], csrf=False)
    def create_customer(self, vals, company_id):
        """
        Registra un nuevo cliente desde el portal.
        Globalizado: company_id = False para que sea compartido.
        """
        try:
            partner = request.env['res.partner'].sudo().create({
                'name': vals.get('name'),
                'email': vals.get('email'),
                'vat': vals.get('mobile'), # Usamos vat para la cédula/RIF
                'phone': vals.get('mobile'), # Guardamos también en phone por si acaso
                'company_id': False, # GLOBAL
                'customer_rank': 1,
            })
            return {'success': True, 'partner_id': partner.id}
        except Exception as e:
            return {'error': str(e)}

    @http.route('/ubs_portal/submit_order', type='json', auth='public', methods=['POST'], csrf=False)
    def submit_order(self, order_data):
        """
        Recibe un pedido del portal y lo guarda como sale.order en borrador.
        """
        try:
            vendedor_id = order_data.get('vendedor_id')
            vendedor = request.env['ubs.vendedor'].sudo().browse(vendedor_id)
            company = vendedor.company_id
            
            order_vals = {
                'partner_id': order_data.get('partner_id'),
                'user_id': vendedor.user_id.id,
                'company_id': company.id,
                'order_line': [],
                'state': 'draft',
                'origin': 'Portal UBS PWA',
                'note': 'Pedido desde UBS Portal Ultra PWA.',
            }
            
            pay_currency = order_data.get('payment_currency')
            if pay_currency == 'sec':
                pos_config = request.env['pos.config'].sudo().search([('company_id', '=', company.id)], limit=1)
                if pos_config and pos_config.secondary_currency_id:
                    order_vals['note'] += f"\nMoneda de Pago Preferida: {pos_config.secondary_currency_id.name}"

            for line in order_data.get('lines', []):
                order_vals['order_line'].append((0, 0, {
                    'product_id': line.get('product_id'),
                    'product_uom_qty': line.get('qty'),
                    'price_unit': line.get('price_unit'),
                }))

            order = request.env['sale.order'].sudo().with_company(company).create(order_vals)
            return {'success': True, 'order_name': order.name, 'order_id': order.id}
        except Exception as e:
            return {'error': str(e)}

    @http.route('/ubs_portal/image/<int:product_id>', type='http', auth='public')
    def get_product_image(self, product_id):
        """
        Sirve la imagen del producto con privilegios sudo para asegurar visibilidad pública.
        """
        product = request.env['product.product'].sudo().browse(product_id)
        if not product.exists() or not product.image_128:
            # En lugar de 404, devolver imagen por defecto si existe en el sistema
            # o simplemente redirigir a la imagen genérica de Odoo
            return request.redirect('/web/static/img/placeholder.png')
        
        return request.env['ir.binary'].sudo()._get_image_stream_from(
            product, 'image_128'
        ).get_response()

    @http.route('/ubs_portal/get_orders', type='json', auth='user', methods=['POST'], csrf=False)
    def get_portal_orders(self):
        """
        Devuelve pedidos borrador creados por el portal para ser procesados en el POS.
        Globalizado: Busca pedidos de cualquier compañía.
        """
        orders = request.env['sale.order'].sudo().search([
            ('origin', '=', 'Portal UBS PWA'),
            ('state', '=', 'draft')
        ], order='create_date desc', limit=40)

        result = []
        for o in orders:
            result.append({
                'id': o.id,
                'name': o.name,
                'partner_name': o.partner_id.name,
                'date': o.create_date,
                'amount_total': o.amount_total,
                'lines': [{
                    'product_id': l.product_id.id,
                    'qty': l.product_uom_qty,
                    'price_unit': l.price_unit,
                } for l in o.order_line]
            })
        return {'success': True, 'orders': result}
