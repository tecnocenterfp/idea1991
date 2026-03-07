import os

for c in env['pos.config'].search([]):
    print(f"Config: {c.name}")
    company = c.company_id or env.company
    base = c.currency_id
    sec = c.secondary_currency_id
    from odoo import fields
    today = fields.Date.today()
    if sec:
        print(f"Sec Rounding: {sec.rounding}")
        rate1 = base._convert(1.0, sec, company, today)
        rate2 = base._convert(1.0, sec, company, today, round=False)
        print(f"Convert (round=True): {rate1}")
        print(f"Convert (round=False): {rate2}")
    print("-" * 30)
