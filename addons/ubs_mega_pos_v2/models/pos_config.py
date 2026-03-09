from odoo import api, fields, models
from datetime import date

class UbsMegaPosV2Config(models.Model):
    _inherit = 'pos.config'

    # ── Activación ────────────────────────────────────────────────────────────
    ubs_mega_v2_enabled = fields.Boolean(
        string='Usar UBS MEGA POS V2',
        default=False,
        help='Habilita la interfaz UBS MEGA POS V2 de alto rendimiento (Basada en Caché).',
    )

    # ── Monedas ───────────────────────────────────────────────────────────────
    secondary_currency_id = fields.Many2one(
        'res.currency',
        string='Moneda Secundaria',
        domain=[('active', '=', True)],
        help='Moneda adicional para mostrar precios y totales (ej. USD).',
    )
    secondary_currency_rate = fields.Float(
        string='Tasa Actual',
        compute='_compute_currency_rates_v2',
        digits=(12, 6),
        store=False,
    )
    ubs_ptype_base_label = fields.Char(string='Etiqueta Moneda Base', default='Bolívares (Bs)')
    ubs_ptype_sec_label = fields.Char(string='Etiqueta Moneda Secundaria', default='Dólares ($)')
    
    third_currency_id = fields.Many2one(
        'res.currency',
        string='Tercera Moneda (Ref)',
        domain=[('active', '=', True)],
    )
    third_currency_rate = fields.Float(
        string='Tasa Tercera Moneda',
        compute='_compute_currency_rates_v2',
        digits=(12, 6),
        store=False,
    )
    ubs_ptype_third_label = fields.Char(string='Etiqueta Tercera Moneda', default='Euros (€)')

    # ── Seguridad y Contraseñas (V2) ──────────────────────────────────────────
    ubs_protect_deletion = fields.Boolean(string='Proteger Eliminación de Líneas', default=False)
    ubs_delete_password = fields.Char(string='Clave de Eliminación')
    ubs_discount_password = fields.Char(string='Clave de Descuento')
    ubs_price_password = fields.Char(string='Clave de Cambio de Precio')
    ubs_credit_password = fields.Char(string='Clave de Autorización de Crédito')
    ubs_courtesy_password = fields.Char(string='Clave de Cortesía')
    ubs_cash_password = fields.Char(string='Clave de Efectivo')
    ubs_close_password = fields.Char(string='Clave de Cierre')
    ubs_refund_password = fields.Char(string='Clave de Devolución')

    # ── Ventas y Stock ────────────────────────────────────────────────────────
    ubs_allow_negative_sale = fields.Boolean(string='Permitir Ventas en Negativo', default=False)
    ubs_restrict_out_of_stock = fields.Boolean(string='Restringir Venta sin Stock', default=False)
    ubs_allow_credit = fields.Boolean(string='Permitir Venta a Crédito', default=True)
    default_cash = fields.Float(string='Monto Inicial de Caja Predeterminado', default=0.0)

    # ── Factores de Importación (V2 - Independiente) ──────────────────────────
    ubs_import_factor = fields.Float(
        string='Factor de Importación (USD)',
        default=1.425,
        help='Factor aplicado al Precio Base para obtener el precio USD en productos Importados.'
    )
    ubs_use_bcv_only = fields.Boolean(
        string='Usar Solo Tasa BCV (Nacional)',
        default=True,
        help='Si está activo, los productos Nacionales ignoran el factor y usan paridad 1:1.'
    )

    # ── PWA & App ─────────────────────────────────────────────────────────────
    ubs_pwa_force_nacional_1to1 = fields.Boolean(
        string='Forzar Paridad 1:1 en App',
        default=False,
        help='Permite que la WebApp force la paridad de la moneda secundaria a 1:1 si aplica regla Nacional.'
    )
    ubs_pwa_require_customer = fields.Boolean(
        string='PWA Requiere Cliente',
        default=False,
    )
    ubs_pwa_show_margin = fields.Boolean(
        string='PWA Mostrar Margen',
        default=False,
    )

    # ── Lealtad y Descuentos (V2) ─────────────────────────────────────────────
    ubs_loyalty_points_per_currency = fields.Float(string='Puntos por 1 Moneda Base', default=0.0)
    ubs_loyalty_currency_per_point = fields.Float(string='Monto por Punto', default=0.0)
    ubs_loyalty_password = fields.Char(string='Clave de Canje de Puntos')
    ubs_loyalty_reward_mode = fields.Selection([
        ('global', 'Descuento Global'),
        ('products', 'Productos Específicos')
    ], string='Modalidad de Recompensa', default='global')
    ubs_discount_product_id = fields.Many2one('product.product', string='Producto Descuento Global')
    ubs_discount_product_ids = fields.Many2many('product.product', string='Productos Canjeables')

    # ── WhatsApp Notificaciones (UBS V2) ──────────────────────────────────────
    ubs_whatsapp_enabled = fields.Boolean(string='WhatsApp Habilitado', default=False)
    ubs_whatsapp_phone = fields.Char(string='Teléfono WhatsApp Destino')
    ubs_whatsapp_instance = fields.Char(string='Instancia/API Key WhatsApp')
    ubs_whatsapp_url_template = fields.Text(
        string='Plantilla URL WhatsApp',
        help='Plantilla para el mensaje. Ejemplo: https://wa.me/{{phone}}?text={{message}}',
        default='https://wa.me/{{phone}}?text={{message}}'
    )

    @api.depends('secondary_currency_id', 'third_currency_id', 'currency_id', 'company_id')
    def _compute_currency_rates_v2(self):
        today = fields.Date.today()
        for config in self:
            company = config.company_id or self.env.company
            if config.secondary_currency_id and config.currency_id:
                try:
                    config.secondary_currency_rate = config.currency_id._convert(
                        1.0, config.secondary_currency_id, company, today, round=False
                    )
                except Exception: config.secondary_currency_rate = 1.0
            else: config.secondary_currency_rate = 1.0
            
            if config.third_currency_id and config.currency_id:
                try:
                    config.third_currency_rate = config.currency_id._convert(
                        1.0, config.third_currency_id, company, today, round=False
                    )
                except Exception: config.third_currency_rate = 1.0
            else: config.third_currency_rate = 1.0

    def action_open_mega_pos_v2(self):
        """Abre la interfaz UBS MEGA POS V2."""
        self.ensure_one()
        return {
            'type': 'ir.actions.act_url',
            'url': f'/mega_pos_v2/ui/{self.id}',
            'target': 'self',
        }

    def open_ui(self):
        """Override: Redirige al MEGA POS V2 si está habilitado."""
        self.ensure_one()
        if self.ubs_mega_v2_enabled:
            return self.action_open_mega_pos_v2()
        return super().open_ui()

    def action_ubs_recompute_cache(self):
        """Dispara el re-cálculo masivo del caché para esta empresa."""
        self.ensure_one()
        cache_obj = self.env['ubs.pos.cache']
        # Pasamos el contexto del config actual para que el recompute lo use
        cache_obj.with_context(ubs_pos_config_id=self.id).run_full_recompute()
        return {
            'type': 'ir.actions.client',
            'tag': 'display_notification',
            'params': {
                'title': 'Sincronización Completa',
                'message': f'Caché actualizado para {self.company_id.name} usando factor {self.ubs_import_factor}',
                'type': 'success',
                'sticky': False,
            }
        }
