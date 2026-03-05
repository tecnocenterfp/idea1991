# -*- coding: utf-8 -*-
from odoo import models, fields, api, SUPERUSER_ID

class ProductTemplate(models.Model):
    _inherit = 'product.template'

    ubs_min_stock = fields.Float(string="Stock Mínimo", default=0.0, help="Nivel de stock por debajo del cual el producto aparecerá en el reporte de stock bajo.")
    ubs_is_low_stock = fields.Boolean(string="Stock Bajo", compute="_compute_ubs_is_low_stock", store=True)

    @api.depends('qty_available', 'ubs_min_stock')
    def _compute_ubs_is_low_stock(self):
        for product in self:
            product.ubs_is_low_stock = product.qty_available < product.ubs_min_stock

    def get_ubs_stock_status(self, company_id=None):
        """ Devuelve el estado de stock como texto basado en el umbral (Aislamiento Total) """
        self.ensure_one()
        # AISLAMIENTO TOTAL con SUPERUSER_ID para evitar 403
        this = self.with_user(SUPERUSER_ID)
        
        if not company_id:
            company = this.env.company
        else:
            company = this.env['res.company'].browse(company_id)

        # Usamos ubicación física por sucursal
        warehouse = this.env['stock.warehouse'].search([('company_id', '=', company.id)], limit=1)
        if not warehouse or not warehouse.lot_stock_id:
            return company.ubs_web_stock_label_empty

        # ID de variante (template vs product)
        p_id = this.product_variant_id.id if hasattr(this, 'product_variant_id') and this.product_variant_id else this.id
        
        domain = [
            ('product_id', '=', p_id),
            ('location_id', 'child_of', warehouse.lot_stock_id.id)
        ]
        # Búsqueda directa en quants con superusuario
        quants = this.env['stock.quant'].search(domain)
        qty = sum(quants.mapped('quantity')) - sum(quants.mapped('reserved_quantity'))
        
        if qty <= 0:
            return company.ubs_web_stock_label_empty
        elif qty <= company.ubs_web_low_stock_threshold:
            return company.ubs_web_stock_label_low
        else:
            return company.ubs_web_stock_label_available

    def get_ubs_all_stores_stock_status(self):
        """ Retorna una lista segura (Strings) de tiendas con disponibilidad positiva """
        self.ensure_one()
        # AISLAMIENTO TOTAL con SUPERUSER_ID para evitar 403
        this = self.with_user(SUPERUSER_ID)
        all_pickup_companies = this.env['res.company'].search([('ubs_web_can_pickup', '=', True)])
        store_availability = []
        
        for company in all_pickup_companies:
            status = this.get_ubs_stock_status(company.id)
            # Solo mostrar si tiene stock
            if status != company.ubs_web_stock_label_empty:
                # Convertimos TODO a strings planos para que la plantilla no toque modelos
                store_availability.append({
                    'name': str(company.name),
                    'status': str(status),
                    'city': str(company.city or ''),
                    'label_available': str(company.ubs_web_stock_label_available or ''),
                    'label_low': str(company.ubs_web_stock_label_low or ''),
                })
        return store_availability

class ProductProduct(models.Model):
    _inherit = 'product.product'

    def get_ubs_stock_status(self, company_id=None):
        return self.product_tmpl_id.get_ubs_stock_status(company_id)
    
    def get_ubs_all_stores_stock_status(self):
        return self.product_tmpl_id.get_ubs_all_stores_stock_status()
