import os

files = [
    r'c:\Users\Controlador\Videos\multipistons\addons\ubs_mega_pos\static\src\xml\Components.xml',
    r'c:\Users\Controlador\Videos\multipistons\addons\ubs_mega_pos\static\src\xml\Cart.xml'
]

for f in files:
    with open(f, 'r', encoding='utf-8') as file:
        content = file.read()
    
    # Replace the incorrectly escaped quotes \'\' with ''
    content = content.replace(r"\'\'", "''")
    
    with open(f, 'w', encoding='utf-8') as file:
        file.write(content)

print("Fixed escaped quotes in XML")
