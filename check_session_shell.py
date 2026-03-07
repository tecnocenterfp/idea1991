import sys
with open('/tmp/session_debug.txt', 'w') as f:
    session = env['pos.session'].search([('state', '=', 'opened')], limit=1)
    if session:
        f.write(f"DEBUG_SESSION: ID={session.id}, Name={session.name}\n")
        f.write(f"DEBUG_CONFIG: ID={session.config_id.id}, Name={session.config_id.name}\n")
        f.write(f"DEBUG_PL: Default PL ID={session.config_id.pricelist_id.id}, Name={session.config_id.pricelist_id.name}\n")
        # Check all pricelists
        pls = env['product.pricelist'].search([])
        for pl in pls:
            f.write(f"PL_LIST: ID={pl.id}, Name={pl.name}\n")
    else:
        f.write("DEBUG_SESSION: No open session found\n")
