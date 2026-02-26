print("\n--- Verificando Regla de Vendedores (Backend) ---")
# Check as admin without company restrictions
admin_env = env(context={'allowed_company_ids': [1,2]})
vendedores = admin_env['ubs.vendedor'].search([])
for v in vendedores:
    comp = v.company_id.name if v.company_id else 'Todas'
    print("Admin ve Vendedor: {}, Compania: {}".format(v.name, comp))

# Check with company context (simulate user with access to 1 company)
sf_env = env(context={'allowed_company_ids': [1]})
sf_vendedores = sf_env['ubs.vendedor'].search([])
print("Company 1 (San Francisco) ve {} vendedores.".format(len(sf_vendedores)))

ve_env = env(context={'allowed_company_ids': [2]})
ve_vendedores = ve_env['ubs.vendedor'].search([])
print("Company 2 (VE Company) ve {} vendedores.".format(len(ve_vendedores)))

print("\n--- Verificando Filtrado de Pedidos en POS ---")
pos_sf = admin_env['pos.session'].search([('config_id.company_id', '=', 1)], limit=1)
if pos_sf:
    print("POS Session: {}, Company: {}".format(pos_sf.name, pos_sf.company_id.name))
    orders = pos_sf.ubs_get_portal_orders()
    print("Órdenes encontradas para San Francisco:", len(orders.get('orders', [])))

pos_ve = admin_env['pos.session'].search([('config_id.company_id', '=', 2)], limit=1)
if pos_ve:
    print("POS Session: {}, Company: {}".format(pos_ve.name, pos_ve.company_id.name))
    orders = pos_ve.ubs_get_portal_orders()
    print("Órdenes encontradas para VE Company:", len(orders.get('orders', [])))
