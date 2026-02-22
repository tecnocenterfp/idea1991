program = env['loyalty.program'].search([('program_type', '=', 'loyalty')], limit=1)
if program:
    env.cr.execute('SELECT id, ubs_loyalty_points FROM res_partner WHERE ubs_loyalty_points > 0')
    for partner_id, pts in env.cr.fetchall():
        card = env['loyalty.card'].search([('partner_id', '=', partner_id), ('program_id', '=', program.id)])
        if not card:
            env['loyalty.card'].create({'partner_id': partner_id, 'program_id': program.id, 'points': pts})
        else:
            card.points = pts
    env.cr.commit()
    print('MIGRACION EXITOSA')

