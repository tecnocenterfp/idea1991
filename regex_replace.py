import os
import re

files = [
    r'c:\Users\Controlador\Videos\multipistons\addons\ubs_mega_pos\static\src\xml\Components.xml',
    r'c:\Users\Controlador\Videos\multipistons\addons\ubs_mega_pos\static\src\xml\Cart.xml'
]

for f in files:
    with open(f, 'r', encoding='utf-8') as file:
        content = file.read()
    
    # Replacement 1: <t t-esc="this.store.XYZSym"/> <t t-esc="(EXPR).toFixed(2)"/>
    content = re.sub(
        r'<t t-esc="this\.store\.([a-zA-Z]+Sym)"\s*/>\s*<t t-esc="([^"]+)\.toFixed\(2\)"\s*/>',
        r'<t t-esc="window.MegaPos.formatCurrency(\2, this.store.\1)"/>', 
        content
    )
    
    # Replacement 2: <t t-esc="store.XYZSym"/> <t t-esc="(EXPR).toFixed(2)"/>
    content = re.sub(
        r'<t t-esc="store\.([a-zA-Z]+Sym)"\s*/>\s*<t t-esc="([^"]+)\.toFixed\(2\)"\s*/>',
        r'<t t-esc="window.MegaPos.formatCurrency(\2, store.\1)"/>', 
        content
    )
    
    # Replacement 3: <t t-esc="payment.currency"/> <t t-esc="payment.amount.toFixed(2)"/>
    content = re.sub(
        r'<t t-esc="payment\.currency"\s*/>\s*<t t-esc="payment\.amount\.toFixed\(2\)"\s*/>',
        r'<t t-esc="window.MegaPos.formatCurrency(payment.amount, payment.currency)"/>', 
        content
    )

    # Replacement 4: <t t-esc="p.currency_symbol || this.store.baseSym"/> <t t-esc="p.amount.toFixed(2)"/>
    content = re.sub(
        r'<t t-esc="p\.currency_symbol \|\| this\.store\.baseSym"\s*/>\s*<t t-esc="p\.amount\.toFixed\(2\)"\s*/>',
        r'<t t-esc="window.MegaPos.formatCurrency(p.amount, p.currency_symbol || this.store.baseSym)"/>', 
        content
    )
    
    # Replacement 5: <t t-esc="pl.currency_symbol"/> <t t-esc="pl.base_price.toFixed(2)"/>
    content = re.sub(
        r'<t t-esc="pl\.currency_symbol"\s*/>\s*<t t-esc="([^"]+)\.toFixed\(2\)"\s*/>',
        r'<t t-esc="window.MegaPos.formatCurrency(\1, pl.currency_symbol)"/>', 
        content
    )

    # Remaining .toFixed(2) inside t-esc strings -> replace with window.MegaPos.formatCurrency(expr, '')
    content = re.sub(
        r'<t t-esc="([^"]+)\.toFixed\(2\)"\s*/>',
        r'<t t-esc="window.MegaPos.formatCurrency(\1, \'\')"/>', 
        content
    )
    
    # Also replace .toFixed(0) with toLocaleString('de-DE') 
    content = re.sub(
        r'\.toFixed\(0\)',
        r".toLocaleString('de-DE')", 
        content
    )

    with open(f, 'w', encoding='utf-8') as file:
        file.write(content)

print('Replaced XML references successfully')
