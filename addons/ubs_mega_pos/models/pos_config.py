# -*- coding: utf-8 -*-
from odoo import api, fields, models
from datetime import date


class UbsMegaPosConfig(models.Model):
    _inherit = 'pos.config'

    # ── Activación ────────────────────────────────────────────────────────────
    ubs_mega_enabled = fields.Boolean(
        string='Usar UBS MEGA POS',
        default=False,
        help='Habilita la interfaz UBS MEGA POS de alto rendimiento.',
    )

    # ── Monedas ───────────────────────────────────────────────────────────────
    secondary_currency_id = fields.Many2one(
        'res.currency',
        string='Moneda Secundaria',
        domain=[('active', '=', True)],
        help='Moneda adicional para mostrar precios y totales (ej. USD). '
             'Los registros contables siempre se procesan en la moneda principal.',
    )
    secondary_currency_rate = fields.Float(
        string='Tasa Actual',
        compute='_compute_currency_rates',
        digits=(12, 6),
        store=False,
    )
    ubs_ptype_base_label = fields.Char(
        string='Etiqueta Moneda Base',
        default='Bolívares (Bs)',
    )
    ubs_ptype_sec_label = fields.Char(
        string='Etiqueta Moneda Secundaria',
        default='Dólares ($)',
    )
    # -- Tercera Moneda --
    third_currency_id = fields.Many2one(
        'res.currency',
        string='Tercera Moneda (Ref)',
        domain=[('active', '=', True)],
        help='Opcional: Tercera moneda para referencia visual.',
    )
    third_currency_rate = fields.Float(
        string='Tasa Tercera Moneda',
        compute='_compute_currency_rates',
        digits=(12, 6),
        store=False,
    )
    ubs_ptype_third_label = fields.Char(
        string='Etiqueta Tercera Moneda',
        default='Euros (€)',
    )

    # ── Seguridad y Contraseñas ───────────────────────────────────────────────
    ubs_protect_deletion = fields.Boolean(
        string='Proteger Eliminación de Líneas',
        default=False,
    )
    ubs_delete_password = fields.Char(string='Clave de Eliminación')
    ubs_discount_password = fields.Char(string='Clave de Descuento')
    ubs_price_password = fields.Char(string='Clave de Cambio de Precio')
    ubs_credit_password = fields.Char(string='Clave de Autorización de Crédito')
    ubs_courtesy_password = fields.Char(string='Clave de Cortesía')
    ubs_cash_password = fields.Char(
        string='Clave de Efectivo',
        help='Contraseña requerida para pagos en efectivo',
    )
    ubs_close_password = fields.Char(
        string='Clave de Cierre',
        help='Contraseña requerida para cerrar sesión libremente',
    )
    ubs_refund_password = fields.Char(string='Clave de Devolución')

    # ── Ventas y Stock ────────────────────────────────────────────────────────
    ubs_allow_negative_sale = fields.Boolean(
        string='Permitir Ventas en Negativo',
        default=False,
    )
    ubs_restrict_out_of_stock = fields.Boolean(
        string='Restringir Venta sin Stock',
        default=False,
    )
    ubs_allow_credit = fields.Boolean(
        string='Permitir Venta a Crédito',
        default=True,
    )
    default_cash = fields.Float(
        string='Monto Inicial de Caja Predeterminado',
        default=0.0,
    )
    ubs_whatsapp_notify_number = fields.Char(
        string='Número de WhatsApp para Reportes',
        help='Número con formato internacional (ej. 584121234567) para recibir reportes de cierre.',
    )

    # ── PWA Config ────────────────────────────────────────────────────────────
    ubs_pwa_force_nacional_1to1 = fields.Boolean(
        string='PWA: Forzar 1:1 en Nacional',
        default=True,
        help='Si está activo, los productos con lista de precios Nacional se mostrarán con tasa 1:1 para USD.',
    )
    ubs_pwa_require_customer = fields.Boolean(
        string='PWA: Requerir Cliente',
        default=True,
        help='Si está activo, el vendedor debe seleccionar un cliente antes de procesar el pedido.',
    )
    ubs_pwa_show_margin = fields.Boolean(
        string='PWA: Mostrar Margen',
        default=False,
        help='Muestra el margen de ganancia estimado en el detalle del producto (solo para vendedores).',
    )

    # ── Lealtad y Descuentos ──────────────────────────────────────────────────
    ubs_loyalty_points_per_currency = fields.Float(
        string='Puntos otorgados por cada 1 en Moneda Base',
        default=0.0,
        help='Ej. Si vale 1, por cada $1 gastado el cliente gana 1 punto.',
    )
    ubs_loyalty_currency_per_point = fields.Float(
        string='Monto en Moneda Base por cada Punto',
        default=0.0,
        help='Ej. Si vale 0.05, el cliente ahorra $0.05 por cada punto canjeado.',
    )
    ubs_loyalty_password = fields.Char(string='Clave de Canje de Puntos')
    ubs_loyalty_reward_mode = fields.Selection([
        ('global', 'Descuento Global en Factura'),
        ('products', 'Seleccionar Productos Específicos')
    ], string='Modalidad de Recompensa', default='global')
    ubs_discount_product_id = fields.Many2one(
        'product.product',
        string='Producto para Descuento Global',
        domain=[('sale_ok', '=', True)],
        help='Producto usado para aplicar la línea de descuento global.',
    )
    ubs_discount_product_ids = fields.Many2many(
        'product.product',
        string='Productos Canjeables por Puntos',
        domain=[('sale_ok', '=', True)],
        help='Lista de productos que el cliente puede escoger canjear con sus puntos.',
    )

    @api.depends('secondary_currency_id', 'third_currency_id', 'currency_id', 'company_id')
    def _compute_currency_rates(self):
        today = fields.Date.today()
        for config in self:
            company = config.company_id or self.env.company
            # Moneda Secundaria
            if config.secondary_currency_id and config.currency_id:
                try:
                    config.secondary_currency_rate = config.currency_id._convert(
                        1.0, config.secondary_currency_id, company, today, round=False
                    )
                except Exception:
                    config.secondary_currency_rate = 1.0
            else:
                config.secondary_currency_rate = 1.0
            
            # Tercera Moneda
            if config.third_currency_id and config.currency_id:
                try:
                    config.third_currency_rate = config.currency_id._convert(
                        1.0, config.third_currency_id, company, today, round=False
                    )
                except Exception:
                    config.third_currency_rate = 1.0
            else:
                config.third_currency_rate = 1.0

    def action_open_mega_pos(self):
        """Abre la interfaz UBS MEGA POS."""
        self.ensure_one()
        return {
            'type': 'ir.actions.act_url',
            'url': f'/mega_pos/ui/{self.id}',
            'target': 'self',
        }

    def open_ui(self):
        """Override: Redirige al MEGA POS si está habilitado."""
        self.ensure_one()
        if self.ubs_mega_enabled:
            return self.action_open_mega_pos()
        return super().open_ui()

    @api.constrains('payment_method_ids', 'secondary_currency_id', 'currency_id')
    def _check_currencies_mega(self):
        from odoo.exceptions import ValidationError
        from odoo.tools.translate import _
        for config in self:
            if not config.ubs_mega_enabled:
                continue
            allowed_currency_ids = [config.currency_id.id]
            if config.secondary_currency_id:
                allowed_currency_ids.append(config.secondary_currency_id.id)
            if config.third_currency_id:
                allowed_currency_ids.append(config.third_currency_id.id)
            for pm in config.payment_method_ids:
                if pm.journal_id and pm.journal_id.currency_id:
                    if pm.journal_id.currency_id.id not in allowed_currency_ids:
                        raise ValidationError(_(
                            "El método de pago '%s' tiene una moneda (%s) no permitida. "
                            "Debe ser %s, %s o %s."
                        ) % (
                            pm.name,
                            pm.journal_id.currency_id.name,
                            config.currency_id.name,
                            config.secondary_currency_id.name if config.secondary_currency_id else 'N/A',
                            config.third_currency_id.name if config.third_currency_id else 'N/A',
                        ))
