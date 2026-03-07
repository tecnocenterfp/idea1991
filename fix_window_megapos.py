import os

files = [
    r'c:\Users\Controlador\Videos\multipistons\addons\ubs_mega_pos\static\src\xml\Components.xml',
    r'c:\Users\Controlador\Videos\multipistons\addons\ubs_mega_pos\static\src\xml\Cart.xml'
]

for f in files:
    with open(f, 'r', encoding='utf-8') as file:
        content = file.read()
    
    # 1. Replace cases where store.XYZ is the second argument -> store.formatCurrency 
    import re
    content = re.sub(
        r'window\.MegaPos\.formatCurrency\(([^,]+),\s*store\.([a-zA-Z]+Sym)\)',
        r'store.formatCurrency(\1, store.\2)',
        content
    )
    
    # 2. Replace all remaining 'window.MegaPos.' with 'this.store.'
    content = content.replace('window.MegaPos.', 'this.store.')
    
    # 3. Note: If we happen to have this.store.this.store... fix it
    content = content.replace('this.store.this.store.', 'this.store.')
    
    with open(f, 'w', encoding='utf-8') as file:
        file.write(content)

print("Replaced window.MegaPos with store bindings in XML")
