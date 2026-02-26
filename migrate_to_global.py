import sys
sys.path.append('/usr/lib/python3/dist-packages')
import odoo
odoo.tools.config.parse_config(['-c', '/etc/odoo/odoo.conf'])
registry = odoo.modules.registry.Registry('piston_demo')

with registry.cursor() as cr:
    env = odoo.api.Environment(cr, odoo.SUPERUSER_ID, {})
    
    # 1. Update all partners (except actual companies) to be global
    # Actually, making all partners global is sometimes dangerous if they are users.
    # but the requirement is to share customers. Let's make all active partners global.
    partners = env['res.partner'].search([('company_id', '!=', False)])
    updated_partners = 0
    for p in partners:
        # Avoid changing companies themselves if possible, but Odoo sometimes requires companies to have company_id=False or matching.
        if not p.is_company or p.customer_rank > 0:
            p.company_id = False
            updated_partners += 1
            
    # 2. Update loyalty programs
    programs = env['loyalty.program'].search([('company_id', '!=', False)])
    updated_programs = len(programs)
    programs.write({'company_id': False})
    
    # 3. Update loyalty cards
    cards = env['loyalty.card'].search([('company_id', '!=', False)])
    updated_cards = len(cards)
    cards.write({'company_id': False})
    
    env.cr.commit()
    print(f"Migration completed:")
    print(f"- Partners updated: {updated_partners}")
    print(f"- Programs updated: {updated_programs}")
    print(f"- Cards updated: {updated_cards}")
