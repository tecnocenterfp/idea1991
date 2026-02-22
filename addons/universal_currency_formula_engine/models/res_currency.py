from odoo import models, fields, api
from odoo.tools.safe_eval import safe_eval
import logging

_logger = logging.getLogger(__name__)

class ResCurrency(models.Model):
    _inherit = 'res.currency'

    x_formula_activa = fields.Boolean(string="Activar Fórmula Dinámica", default=False)
    x_string_formula = fields.Char(string="Fórmula de Cálculo", help="Ejemplo: (USD * 1.05) / EUR")

    def _compute_dynamic_rate(self):
        self.ensure_one()
        if not self.x_formula_activa or not self.x_string_formula:
            return 1.0

        formula = self.x_string_formula
        # Get all active currencies to map their codes to rates
        currencies = self.env['res.currency'].search([])
        currency_map = {c.name: c.rate for c in currencies}
        
        # Replace currency codes in formula with their rates
        # We process from longest to shortest to avoid partial replacements (e.g. US vs USD)
        sorted_codes = sorted(currency_map.keys(), key=len, reverse=True)
        
        for code in sorted_codes:
            if code in formula:
                rate_val = currency_map[code]
                formula = formula.replace(code, str(rate_val))
                
        try:
            # Safe eval the math expression
            result_rate = safe_eval(formula)
            return float(result_rate)
        except Exception as e:
            _logger.error("Error evaluating currency formula for %s: %s", self.name, str(e))
            return self.rate # Fallback to current rate

    def action_update_rate(self):
        """Calculates the rate and updates/creates a res.currency.rate entry for today."""
        self.ensure_one()
        if not self.x_formula_activa:
            return

        new_rate = self._compute_dynamic_rate()
        today = fields.Date.today()
        company = self.env.company
        
        # Check if rate exists for today
        rate_obj = self.env['res.currency.rate']
        existing_rate = rate_obj.search([
            ('currency_id', '=', self.id),
            ('name', '=', today),
            ('company_id', '=', company.id)
        ], limit=1)

        if existing_rate:
            existing_rate.rate = new_rate
        else:
            rate_obj.create({
                'currency_id': self.id,
                'name': today,
                'rate': new_rate,
                'company_id': company.id,
            })
