taxes = env['account.tax'].search([])
print(f"Fixing {len(taxes)} taxes")
for tax in taxes:
    tax.company_id = 1

accounts = env['account.account'].search([])
print(f"Fixing {len(accounts)} accounts")
for acc in accounts:
    if hasattr(acc, 'company_ids'):
        try:
            acc.company_ids = [(4, 1)]
        except Exception:
            pass
    elif hasattr(acc, 'company_id'):
        acc.company_id = 1

reparts = env['account.tax.repartition.line'].search([])
print(f"Fixing {len(reparts)} repartition lines")
for rep in reparts:
    try:
        rep.company_id = 1
    except Exception:
        pass

env.cr.commit()
print("Success")
