import os

for c in env['pos.config'].search([]):
    print(f"Config: {c.name}")
    company = c.company_id or env.company
    print(f"Company: {company.name}")
    base = c.currency_id
    sec = c.secondary_currency_id
    from odoo import fields
    today = fields.Date.today()
    if sec:
        print(f"Base: {base.name} (ID: {base.id}), Sec: {sec.name} (ID: {sec.id})")
        
        # Check rates
        rates = base._get_rates(company, today)
        print(f"_get_rates({base.id}): {rates.get(base.id, 'N/A')}")
        rates_sec = sec._get_rates(company, today)
        print(f"_get_rates({sec.id}): {rates_sec.get(sec.id, 'N/A')}")
        
        # Manually perform convert logic
        if base.id in rates and sec.id in rates_sec:
            manual_conv = (1.0 / rates[base.id]) * rates_sec[sec.id]
            print(f"Manual conversion base->sec: {manual_conv}")
            
        rate1 = base._convert(1.0, sec, company, today)
        print(f"base._convert(1.0, sec): {rate1}")
    else:
        print("No Secondary Currency")
    print("-" * 30)
