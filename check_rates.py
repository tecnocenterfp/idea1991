import logging
from odoo import api, fields, models, _

# Set up logging to a file in /tmp so it's easy to read
logging.basicConfig(filename='/tmp/check_rates.log', level=logging.INFO)
_logger = logging.getLogger('CheckRates')

def check():
    session = env['pos.session'].search([('state', '=', 'opened')], limit=1)
    if not session:
        print("No active session")
        return

    config = session.config_id
    print(f"POS CONFIG: {config.name}")
    print(f"Base Currency: {config.currency_id.name} (Symbol: {config.currency_id.symbol})")
    print(f"Sec Currency: {config.secondary_currency_id.name} (Symbol: {config.secondary_currency_id.symbol})")
    print(f"Third Currency: {config.third_currency_id.name} (Symbol: {config.third_currency_id.symbol})")
    
    # Check "Nacional" pricelist
    nacional_pl = env['product.pricelist'].search([('name', 'ilike', 'Nacional')], limit=1)
    if nacional_pl:
        print(f"Pricelist: {nacional_pl.name}")
        print(f"PL Currency: {nacional_pl.currency_id.name} (Symbol: {nacional_pl.currency_id.symbol})")
        
        # Check rates
        for curr in [config.currency_id, config.secondary_currency_id, config.third_currency_id]:
            if curr:
                try:
                    rate = nacional_pl.currency_id._convert(1.0, curr, config.company_id, fields.Date.today())
                    print(f"Rate {nacional_pl.currency_id.name} -> {curr.name}: {rate}")
                except Exception as e:
                    print(f"Error converting {nacional_pl.currency_id.name} -> {curr.name}: {e}")

if __name__ == "__main__":
    check()
