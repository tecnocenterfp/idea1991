
# Script robusto para reparar cuentas de productos de descuento en Odoo 19/18
model = env['account.account']
fields = model._fields.keys()
print(f"Campos disponibles en account.account: {list(fields)[:10]}...")

company = env['res.company'].search([], limit=1)
domain = []
if 'company_id' in fields:
    domain = [('company_id', '=', company.id)]
elif 'company_ids' in fields:
    domain = [('company_ids', 'in', company.id)]

expense_acc = env['account.account'].search(domain + [('account_type', '=', 'expense')], limit=1)
income_acc = env['account.account'].search(domain + [('account_type', '=', 'income')], limit=1)

if not expense_acc:
    expense_acc = env['account.account'].search([('account_type', '=', 'expense')], limit=1)
if not income_acc:
    income_acc = env['account.account'].search([('account_type', '=', 'income')], limit=1)

print(f"Cuentas encontradas: Gastos={expense_acc.code}, Ingresos={income_acc.code}")

# Buscar productos que puedan ser el descuento
products = env['product.template'].search([('name', 'ilike', 'Descuento')])
for p in products:
    p.property_account_expense_id = expense_acc.id
    p.property_account_income_id = income_acc.id
    print(f"Reparado: {p.name} (ID: {p.id})")

env.cr.commit()
print("MIGRACION COMPLETADA CON EXITO")
