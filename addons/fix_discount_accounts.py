company = env['res.company'].search([], limit=1)
expense_acc = env['account.account'].search([('company_id', '=', company.id), ('account_type', '=', 'expense')], limit=1)
income_acc = env['account.account'].search([('company_id', '=', company.id), ('account_type', '=', 'income')], limit=1)
products = env['product.template'].search([('name', 'ilike', 'Descuento por Puntos')])
for p in products:
    p.property_account_expense_id = expense_acc.id
    p.property_account_income_id = income_acc.id
    print(f'Reparado: {p.name}')
env.cr.commit()
print('SCRIPT DE REPARACION COMPLETADO')

