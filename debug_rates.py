import os

for c in env['pos.config'].search([]):
    print(f"Config: {c.name}")
    print(f"Base: {c.currency_id.name} (ID: {c.currency_id.id})")
    if c.secondary_currency_id:
        print(f"Sec: {c.secondary_currency_id.name} (ID: {c.secondary_currency_id.id})")
        try:
            from odoo import fields
            rate = c.currency_id._convert(1.0, c.secondary_currency_id, c.company_id, fields.Date.today())
            print(f"Converted Rate: {rate}")
            
            # Additional debug info about the rate
            rate_rec = env['res.currency.rate'].search([
                ('currency_id', '=', c.secondary_currency_id.id),
                ('name', '<=', fields.Date.today())
            ], limit=1, order='name desc')
            if rate_rec:
                print(f"Rate Record found: Name={rate_rec.name}, Rate={rate_rec.rate}, Original={getattr(rate_rec, 'x_original_rate', 'N/A')}")
            else:
                print("No rate record found for secondary currency.")
                
        except Exception as e:
            print(f"Convert error: {e}")
    else:
        print("No Secondary Currency")
    print("-" * 30)
