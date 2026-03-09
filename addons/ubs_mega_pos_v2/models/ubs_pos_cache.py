# -*- coding: utf-8 -*-
from odoo import models, fields, api, _
import json
import logging

_logger = logging.getLogger(__name__)

class UbsPosCache(models.Model):
    _name = 'ubs.pos.cache'
    _description = 'Caché de Producto para UBS MEGA POS V2'
    _rec_name = 'product_id'

    product_id = fields.Many2one('product.product', string='Producto', required=True, ondelete='cascade', index=True)
    company_id = fields.Many2one('res.company', string='Empresa', required=True, ondelete='cascade', index=True)
    origin_type = fields.Selection([
        ('nacional', 'Nacional'),
        ('importado', 'Importado')
    ], string='Origen (Logica)', default='importado', required=True)

    # Precios en las 3 monedas
    price_ref = fields.Float(string='Precio REF', digits='Product Price', default=0.0)
    price_usd = fields.Float(string='Precio $', digits='Product Price', default=0.0)
    price_bs = fields.Float(string='Precio Bs', digits='Product Price', default=0.0)

    # Stock
    stock_qty = fields.Float(string='Stock Real', digits='Product Unit of Measure', default=0.0)
    
    # Escalas de volumen (JSON para el frontend)
    price_tiers_json = fields.Text(string='Scales JSON (Legacy)', help='Escalas de volumen pre-calculadas.')
    price_tiers_json_full = fields.Text(string='Scales JSON Full', help='UNIFICACIÓN Zero-Logic V3: Precios escalados listos para POS.')

    last_update = fields.Datetime(string='Última Actualización', default=fields.Datetime.now)

    _sql_constraints = [
        ('unique_product_company', 'unique(product_id, company_id)', 'Ya existe un caché para este producto en la empresa seleccionada.'),
    ]

    @api.model
    def run_full_recompute(self):
        """Calcula el caché para TODOS los productos disponibles en POS."""
        companies = self.env['res.company'].search([])
        products = self.env['product.product'].search([('available_in_pos', '=', True)])
        
        # Intentar obtener config_id del contexto (si viene de botón en config)
        config_context = self.env['pos.config'].browse(self.env.context.get('ubs_pos_config_id')) if self.env.context.get('ubs_pos_config_id') else None

        for company in companies:
            config = config_context if config_context and config_context.company_id == company else \
                     self.env['pos.config'].search([('company_id', '=', company.id)], limit=1)
            
            import_factor = config.ubs_import_factor if config else 1.425
            use_bcv_only = config.ubs_use_bcv_only if config else True
            
            for product in products:
                self._recompute_product(product, company, import_factor=import_factor, use_bcv_only=use_bcv_only)
        return True

    @api.model
    def _recompute_product(self, product, company, import_factor=None, use_bcv_only=None):
        """Calcula una entrada única de caché."""
        cache = self.search([('product_id', '=', product.id), ('company_id', '=', company.id)], limit=1)
        if not cache:
            cache = self.create({'product_id': product.id, 'company_id': company.id})

        # --- OBTENER FACTORES SI NO VIENEN ---
        if import_factor is None or use_bcv_only is None:
            config = self.env['pos.config'].search([('company_id', '=', company.id)], limit=1)
            import_factor = config.ubs_import_factor if config else 1.425
            use_bcv_only = config.ubs_use_bcv_only if config else True

        # --- DETERMINAR ORIGEN (NACIONAL VS IMPORTADO) ---
        # Basado en la lógica V1: Buscar si hay una regla específica en una lista de precios 'Nacional'
        is_nacional = False
        nacional_pls = self.env['product.pricelist'].sudo().search([
            ('name', 'ilike', 'nacional'),
            ('company_id', 'in', [company.id, False])
        ])
        
        if nacional_pls:
            item_count = self.env['product.pricelist.item'].sudo().search_count([
                ('pricelist_id', 'in', nacional_pls.ids),
                '|', ('product_id', '=', product.id),
                '|', ('product_tmpl_id', '=', product.product_tmpl_id.id),
                '&', ('applied_on', '=', '2_product_category'), ('categ_id', 'child_of', product.categ_id.id)
            ])
            is_nacional = bool(item_count)

        # --- PRECIOS (Independent V2 Logic) ---
        # El precio base siempre viene de la lista de precios principal (o costo si no hay PL)
        config = self.env['pos.config'].search([('company_id', '=', company.id)], limit=1)
        pl = config.pricelist_id or company.partner_id.property_product_pricelist
        if not pl:
            pl = self.env['product.pricelist'].search([('company_id', 'in', [company.id, False])], limit=1)

        base_price = pl._get_product_price(product, 1.0) if pl else product.lst_price
        
        # Tasa BCV: Buscamos la tasa del sistema para la moneda secundaria -> base
        # o usamos la del config si existe.
        rate_bs = config.third_currency_rate or 1.0 
        
        if is_nacional:
            # Lógica 1:1 Nacional - BCV
            price_ref = base_price or product.lst_price or 0.0
            price_usd = price_ref if use_bcv_only else price_ref * import_factor
            price_bs = price_usd * rate_bs
        else:
            # Lógica Importado - Factor - BCV
            price_ref = base_price or product.lst_price or 0.0
            price_usd = price_ref * import_factor
            price_bs = price_usd * rate_bs
            
        # --- FALLBACK SEGURO (Anti-0,00) ---
        if price_ref <= 0 and product.lst_price > 0:
            price_ref = product.lst_price
            price_usd = price_ref * (1.0 if (is_nacional and use_bcv_only) else import_factor)
            price_bs = price_usd * rate_bs
            _logger.warning("UBS POS CACHE: Producto %s recalculado con fallback de lst_price", product.name)

        # --- STOCK ---
        warehouse = config.picking_type_id.warehouse_id
        quants = self.env['stock.quant'].sudo().search([
            ('product_id', '=', product.id),
            ('location_id', 'child_of', warehouse.lot_stock_id.id)
        ])
        stock_qty = sum(quants.mapped('quantity')) - sum(quants.mapped('reserved_quantity'))

        # --- ESCALAS (PRICE TIERS) ---
        tiers = []
        # UNIFICACIÓN QUIRÚRGICA: Buscar reglas en TODAS las listas de la empresa (no solo la principal)
        # Priorizar reglas específicas de productos
        pl_items = self.env['product.pricelist.item'].sudo().search([
            ('pricelist_id.active', '=', True),
            ('pricelist_id.company_id', 'in', [company.id, False]),
            ('min_quantity', '>', 1), # Solo escalas, no precio base
            '|', ('product_id', '=', product.id),
            '|', ('product_tmpl_id', '=', product.product_tmpl_id.id),
            '&', ('applied_on', '=', '2_product_category'), ('categ_id', 'child_of', product.categ_id.id)
        ], order='min_quantity asc')

        # Deduplicar por min_quantity para evitar redundancia
        seen_qtys = set()
        for item in pl_items:
            if item.min_quantity in seen_qtys:
                continue
            seen_qtys.add(item.min_quantity)
            
            # Calcular precio para esa cantidad usando la lista DONDE se encontró la regla
            p_tier = item.pricelist_id._get_product_price(product, item.min_quantity)
            
            # Recalcular escala usando la misma lógica de factor
            p_tier_usd = p_tier if (is_nacional and use_bcv_only) else p_tier * import_factor
            
            tiers.append({
                'qty': item.min_quantity,
                'price_ref': p_tier,
                'price_usd': p_tier_usd,
                'price_bs': p_tier_usd * rate_bs
            })

        cache.write({
            'origin_type': 'nacional' if is_nacional else 'importado',
            'price_ref': price_ref,
            'price_usd': price_usd,
            'price_bs': price_bs,
            'stock_qty': stock_qty,
            'price_tiers_json': json.dumps(tiers),
            'price_tiers_json_full': json.dumps(tiers),
            'last_update': fields.Datetime.now()
        })
        return True
