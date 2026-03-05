# -*- coding: utf-8 -*-
{
    'name': 'UBS MEGA POS',
    'version': '19.0.1.0.0',
    'category': 'Point of Sale',
    'summary': 'POS unificado de alta performance: doble moneda, portal PWA, lealtad, cupones y más — todo en uno',
    'description': """
UBS MEGA POS — Sistema de Punto de Venta Unificado
===================================================
- Interfaz SPA de alto rendimiento con OWL + Tailwind
- Doble moneda nativa (Bs. + USD) con tasa de cambio automática
- Multi-ticket: varios pedidos simultáneos
- Cliente y moneda seleccionables directamente en el carrito (sin pantalla aparte)
- Control de caja completo: apertura, movimientos de efectivo, cierre
- Listas de precios con tiers por volumen
- Sistema de puntos de lealtad (acumular/canjear)
- Cupones de descuento por código
- Ventas a crédito con autorización por contraseña
- Devoluciones parciales y totales
- Portal PWA para vendedores móviles integrado
- QR de instalación PWA desde el propio POS
- Log de auditoría de cambios de precio
- Consulta de stock multi-empresa
- Modo oscuro (dark mode)
- 100% responsive: PC, tablet y teléfono
""",
    'author': 'UBS',
    'depends': [
        'point_of_sale',
        'web',
        'sale',
        'stock',
        'mail',
        'pos_hr',
        'universal_core_engine',
    ],
    'data': [
        'security/ubs_mega_pos_security.xml',
        'security/ubs_vendedor_security.xml',
        'security/ir.model.access.csv',
        'views/assets.xml',
        'views/pos_config_views.xml',
        'views/pos_payment_views.xml',
        'views/pos_price_log_views.xml',
        'views/res_partner_views.xml',
        'views/ubs_pos_coupon_views.xml',
        'views/ubs_vendedor_views.xml',
        'views/res_config_settings_views.xml',
        'views/templates.xml',
        'views/ubs_reports_templates.xml',
        'views/ubs_reports_views.xml',
    ],
    # Assets gestionados via ir.asset records en views/assets.xml (igual que ubs_pos_interface)
    'installable': True,
    'application': True,
    'license': 'LGPL-3',
}
