# -*- coding: utf-8 -*-
from odoo import api, fields, models
from datetime import date


class PosConfig(models.Model):
    _inherit = 'pos.config'

    secondary_currency_id = fields.Many2one(
        'res.currency',
        string='Moneda Secundaria de Visualización',
        domain=[('active', '=', True)],
        help='Moneda adicional para mostrar precios y totales en la interfaz del POS. '
             'Los registros contables siempre se procesan en la moneda principal de la empresa.',
    )
    ubs_interface_enabled = fields.Boolean(
        string='Usar Interfaz UBS',
        default=False,
        help='Habilita la interfaz gráfica de alto rendimiento de UBS en lugar de la estándar.',
    )

    @api.depends('secondary_currency_id', 'currency_id', 'company_id')
    def _compute_secondary_rate(self):
        """Calcula cuántas unidades de moneda secundaria equivalen a 1 unidad de moneda base."""
        today = fields.Date.today()
        for config in self:
            if config.secondary_currency_id and config.currency_id:
                # Convertimos 1 unidad de la moneda base (ej. USD) a la secundaria (ej. Bs)
                # Odoo maneja internamente la fecha y la compañía para obtener la tasa correcta.
                try:
                    config.secondary_currency_rate = config.currency_id._convert(
                        1.0,
                        config.secondary_currency_id,
                        config.company_id or self.env.company,
                        today,
                        round=False
                    )
                except Exception:
                    config.secondary_currency_rate = 1.0
            else:
                config.secondary_currency_rate = 1.0

    secondary_currency_rate = fields.Float(
        string='Tasa Actual',
        compute='_compute_secondary_rate',
        digits=(12, 6),
        store=False,
    )

    ubs_protect_deletion = fields.Boolean(
        string='Proteger Eliminación de Líneas',
        default=False,
        help='Si está activo, se requerirá una clave para eliminar productos del carrito.',
    )
    ubs_delete_password = fields.Char(
        string='Clave de Eliminación',
        help='Clave requerida para eliminar productos si la protección está activa.',
    )
    ubs_discount_password = fields.Char(
        string='Clave de Descuento',
        help='Clave requerida para aplicar descuentos a líneas o de forma global.',
    )
    ubs_price_password = fields.Char(
        string='Clave de Cambio de Precio',
        help='Clave requerida para cambiar el precio de un producto en el POS.',
    )
    ubs_ptype_base_label = fields.Char(
        string='Etiqueta Moneda Base',
        default='Manejar Bolívares (Bs)',
        help='Nombre personalizado para la opción de pago en Bs.',
    )
    ubs_ptype_sec_label = fields.Char(
        string='Etiqueta Moneda Secundaria',
        default='Manejar Dólares ($)',
        help='Nombre personalizado para la opción de pago en divisas.',
    )
    default_cash = fields.Float(
        string='Monto Inicial de Caja Predeterminado',
        default=0.0,
        help='Monto que aparecerá sugerido al abrir la sesión en el POS.',
    )
    ubs_allow_negative_sale = fields.Boolean(
        string='Permitir Ventas en Negativo',
        default=False,
        help='Si está desactivado, el sistema bloqueará la validación de órdenes con total menor a cero.',
    )
    ubs_restrict_out_of_stock = fields.Boolean(
        string='Restringir Venta sin Stock',
        default=False,
        help='Si está activo, el sistema impedirá agregar al carrito productos con existencia menor o igual a cero.',
    )
    ubs_allow_credit = fields.Boolean(
        string='Permitir Venta a Crédito',
        default=True,
        help='Permite validar órdenes con monto faltante si hay un cliente seleccionado.',
    )
    ubs_credit_password = fields.Char(
        string='Clave de Autorización de Crédito',
        help='Clave requerida para validar una venta que tiene saldo pendiente.',
    )
    ubs_loyalty_password = fields.Char(
        string='Clave de Canje de Puntos',
        help='Clave requerida para autorizar el canje de puntos de lealtad.',
    )

    # --- Puntos de Lealtad y Descuentos --- #
    ubs_discount_product_id = fields.Many2one(
        'product.product',
        string='Producto para Descuentos Globales',
        help='El producto que se agregará como una línea en negativo cuando apliques un descuento general.',
        domain=[('sale_ok', '=', True)]
    )
    ubs_loyalty_points_per_currency = fields.Float(
        string='Puntos otorgados por cada 1 en Moneda Base Pagada',
        default=0.0,
        help='Ej. Si vale 1, por cada $1 gastado (moneda principal) el cliente gana 1 Punto.'
    )
    ubs_loyalty_currency_per_point = fields.Float(
        string='Monto en Moneda Base descontado por cada 1 Punto',
        default=0.0,
        help='Ej. Si vale 0.05, el cliente ahorra $0.05 por cada punto que canjee.'
    )

    def action_open_ubs_interface(self):
        """Action for the dashboard button to open the custom interface."""
        self.ensure_one()
        return {
            'type': 'ir.actions.act_url',
            'url': f'/pos/ui_interface/{self.id}',
            'target': 'self',
        }

    @api.constrains('payment_method_ids', 'secondary_currency_id', 'currency_id', 'journal_id')
    def _check_currencies(self):
        """
        OVERRIDE: Allow payment methods in either the base currency or the 
        secondary currency configured for this POS.
        """
        from odoo.exceptions import ValidationError
        from odoo.tools.translate import _
        
        for config in self:
            # Re-check pricelists (standard logic)
            if config.use_pricelist and config.pricelist_id and config.pricelist_id not in config.available_pricelist_ids:
                raise ValidationError(_("The default pricelist must be included in the available pricelists."))

            # Custom logic for payment methods
            allowed_currency_ids = [config.currency_id.id]
            if config.secondary_currency_id:
                allowed_currency_ids.append(config.secondary_currency_id.id)

            for pm in config.payment_method_ids:
                if pm.journal_id and pm.journal_id.currency_id:
                    if pm.journal_id.currency_id.id not in allowed_currency_ids:
                        raise ValidationError(_(
                            "El método de pago '%s' tiene una moneda (%s) no permitida en esta caja. "
                            "Debe ser %s o %s."
                        ) % (
                            pm.name, 
                            pm.journal_id.currency_id.name, 
                            config.currency_id.name,
                            config.secondary_currency_id.name if config.secondary_currency_id else config.currency_id.name
                        ))

            # Re-check pricelists currency (standard logic)
            if config.use_pricelist and any(config.available_pricelist_ids.mapped(lambda pricelist: pricelist.currency_id.id not in allowed_currency_ids)):
                raise ValidationError(_("Todas las listas de precios deben estar en la moneda principal o secundaria del Punto de Venta."))
            
            if config.invoice_journal_id.currency_id and config.invoice_journal_id.currency_id.id not in allowed_currency_ids:
                raise ValidationError(_("El diario de facturación debe estar en la moneda principal o secundaria del Punto de Venta."))

    def open_ui(self):
        """
        OVERRIDE: Redirect to the UBS custom interface if enabled.
        Otherwise, fall back to the standard Odoo POS UI.
        """
        self.ensure_one()
        if self.ubs_interface_enabled:
            return self.action_open_ubs_interface()
        return super().open_ui()
