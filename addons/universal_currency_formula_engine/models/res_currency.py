from odoo import models, fields, api
from odoo.tools.safe_eval import safe_eval
import logging

_logger = logging.getLogger(__name__)

class ResCurrency(models.Model):
    _inherit = 'res.currency'

    x_formula_activa = fields.Boolean(string="Activar Fórmula Dinámica", default=False)
    x_string_formula = fields.Char(string="Fórmula de Cálculo", help="Ejemplo: (USD * 1.05) / EUR")
    x_omitir_formula_nacional = fields.Boolean(string="Omitir fórmula en Lista Nacional", default=False)

    def _compute_dynamic_rate(self):
        self.ensure_one()
        if not self.x_formula_activa or not self.x_string_formula:
            return self.rate

        formula = self.x_string_formula
        # Get all active currencies to map their codes to rates
        # IMPORTANT: We use the x_original_rate if available to avoid cumulative inflation
        currencies = self.env['res.currency'].search([])
        currency_map = {}
        for c in currencies:
            # We try to get the original rate (BCV) for the calculation
            last_rate = self.env['res.currency.rate'].search([
                ('currency_id', '=', c.id),
                ('company_id', '=', self.env.company.id)
            ], limit=1, order='name desc')
            
            rate_val = last_rate.x_original_rate if last_rate and last_rate.x_original_rate > 0 else c.rate
            currency_map[c.name] = rate_val
        
        # Replace currency codes in formula with their rates
        sorted_codes = sorted(currency_map.keys(), key=len, reverse=True)
        
        for code in sorted_codes:
            if code in formula:
                rate_val = currency_map[code]
                formula = formula.replace(code, str(rate_val))
                
        try:
            result_rate = safe_eval(formula)
            _logger.info("FORMULA RESULT %s: %s -> %s", self.name, formula, result_rate)
            return float(result_rate)
        except Exception as e:
            _logger.error("Error evaluating currency formula for %s: %s", self.name, str(e))
            return self.rate 

    def action_update_rate(self):
        """Calculates the rate and updates/creates a res.currency.rate entry for today."""
        self.ensure_one()
        if not self.x_formula_activa:
            return

        today = fields.Date.context_today(self)
        company = self.env.company
        
        # Original rate is the current rate before applying the formula
        # or the latest non-formula rate. For simplicity, we assume the current
        # rate in the system (if just updated manually or by BCV) is the "base".
        original_rate = self.rate
        new_rate = self._compute_dynamic_rate()
        _logger.info("UPDATE RATE %s: original=%s, new=%s", self.name, original_rate, new_rate)
        
        rate_obj = self.env['res.currency.rate']
        existing_rate = rate_obj.search([
            ('currency_id', '=', self.id),
            ('name', '=', today),
            ('company_id', '=', company.id)
        ], limit=1)

        vals = {
            'currency_id': self.id,
            'name': today,
            'rate': new_rate,
            'x_original_rate': original_rate,
            'company_id': company.id,
        }

        if existing_rate:
            existing_rate.write(vals)
        else:
            rate_obj.create(vals)

        return {
            'type': 'ir.actions.client',
            'tag': 'reload',
        }

    @api.model
    def _convert(self, from_amount, to_currency, company, date, round=True):
        """Override to handle 'Nacional' pricelist bypass."""
        context = self.env.context
        pricelist_id = context.get('pricelist_id')
        
        # Optimization: only check if we have a pricelist
        if pricelist_id:
            pricelist = self.env['product.pricelist'].browse(pricelist_id)
            # Check if this is a 'Nacional' pricelist
            if pricelist.exists():
                pl_name = (pricelist.name or '').lower()
                _logger.info("[CurrencyDebug] _convert context pl_name=%s", pl_name)
                # Ensure we match "Nacional" or "Nacional (USD)" etc correctly
                if 'nacional' in pl_name:
                    _logger.info("[CurrencyDebug] Bypassing formula for Nacional pricelist")
                    # Bypass the formula by using x_original_rate instead of rate
                    # We use the currency of the pricelist to trigger the bypass
                    self = self.with_context(ubs_use_original_rate=True)

        return super(ResCurrency, self)._convert(from_amount, to_currency, company, date, round=round)

    def _get_rates(self, company, date):
        """Override to inject original rate when in bypass mode."""
        # Strip NewId from self to prevent psycopg2 SQL errors during onchange
        self = self._origin
        rates = super(ResCurrency, self)._get_rates(company, date)
        if self.env.context.get('ubs_use_original_rate'):
            # Fetch x_original_rate for all currencies involved
            for currency_id in self.ids:
                if rates.get(currency_id):
                    # Find the original rate for this date (or latest)
                    rate_record = self.env['res.currency.rate'].search([
                        ('currency_id', '=', currency_id),
                        ('name', '<=', date),
                        ('company_id', '=', company.id)
                    ], limit=1, order='name desc')
                    
                    if rate_record and rate_record.x_original_rate > 0:
                        rates[currency_id] = rate_record.x_original_rate
        return rates

class ResCurrencyRate(models.Model):
    _inherit = 'res.currency.rate'

    x_original_rate = fields.Float(string="Tasa Base (BCV/Sin Fórmula)", digits=(12, 6))
