from odoo import models, fields, api
from odoo.tools.safe_eval import safe_eval
import logging

_logger = logging.getLogger(__name__)

class ResCurrency(models.Model):
    _inherit = 'res.currency'

    x_formula_activa = fields.Boolean(string="Activar Fórmula Dinámica", default=False)
    x_string_formula = fields.Char(string="Fórmula de Cálculo", help="Ejemplo: (USD * 1.05) / EUR")
    x_omitir_formula_nacional = fields.Boolean(string="Omitir fórmula en Lista Nacional", default=False)
    x_unidad_por = fields.Float(string="Unidad por (Resultado)", compute="_compute_x_unidad_por", store=True, readonly=True, digits=(12, 6))

    @api.depends('x_string_formula', 'x_formula_activa', 'rate_ids.rate', 'rate_ids.x_original_rate')
    def _compute_x_unidad_por(self):
        for rec in self:
            if rec.x_formula_activa and rec.x_string_formula:
                # Use _compute_dynamic_rate but ensure no truncation
                new_rate = rec._compute_dynamic_rate()
                rec.x_unidad_por = new_rate
            else:
                rec.x_unidad_por = rec.rate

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
            
            # If it's the currency we are calculating, we MUST use its base rate (x_original_rate) 
            # or current system rate, never the formula-result to avoid recursive loops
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
        
        # Siga la fuente de verdad: Recalcular x_unidad_por forzando la evaluación
        new_rate = self._compute_dynamic_rate()
        
        # El original rate es el valor de la moneda sin la fórmula aplicada (ej. para VEF es 1.0 o BCV segun el caso)
        # Pero para el reporte y PWA, necesitamos que 'rate' sea el valor calculado.
        original_rate = self.rate
        
        _logger.info("UPDATE RATE %s: original=%s, new=%s", self.name, original_rate, new_rate)
        
        rate_obj = self.env['res.currency.rate']
        existing_rates = rate_obj.search([
            ('currency_id', '=', self.id),
            ('name', '=', today),
            ('company_id', '=', company.id)
        ])

        vals = {
            'currency_id': self.id,
            'name': today,
            'rate': new_rate,
            'x_original_rate': original_rate,
            'company_id': company.id,
        }

        if existing_rates:
            # Update all existing rates for today to maintain consistency and avoid clashes
            existing_rates.write(vals)
        else:
            rate_obj.create(vals)

        # Forzar que el campo x_unidad_por se actualice en la base de datos inmediatamente
        self.write({'x_unidad_por': new_rate})

        # CRITICAL: Clear caches to ensure POS, PWA and other modules see the new rate immediately
        self.env.registry.clear_cache()
        _logger.info("CACHE CLEARED for currency update: %s", self.name)

        return {
            'type': 'ir.actions.client',
            'tag': 'reload',
        }

    @api.model
    def _convert(self, from_amount, to_currency, company, date, round=True):
        """Override to handle 'Nacional' pricelist bypass."""
        context = self.env.context
        pricelist_id = context.get('pricelist_id')
        
        # Optimization: only check if we have a pricelist OR if target currency forces bypass
        use_original = False
        if pricelist_id:
            pricelist = self.env['product.pricelist'].browse(pricelist_id)
            if pricelist.exists():
                pl_name = (pricelist.name or '').lower()
                if 'nacional' in pl_name:
                    use_original = True

        # If target currency has the 'Omitir Formula' flag, and we are in Nacional context, force 1:1/Original
        if use_original and to_currency.x_omitir_formula_nacional:
            _logger.info("[CurrencyDebug] Bypassing formula for Nacional product/pricelist (to %s)", to_currency.name)
            self = self.with_context(ubs_use_original_rate=True, ubs_force_priority_factor=1.0)
        elif use_original:
            # Even if not checked on target, we might want to flag the bypass for child calls
            self = self.with_context(ubs_use_original_rate=True, ubs_force_priority_factor=1.0)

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

    @api.model_create_multi
    def create(self, vals_list):
        records = super(ResCurrencyRate, self).create(vals_list)
        records._trigger_formula_updates()
        return records

    def write(self, vals):
        res = super(ResCurrencyRate, self).write(vals)
        if 'rate' in vals or 'x_original_rate' in vals:
            self._trigger_formula_updates()
        return res

    def _trigger_formula_updates(self):
        """If a base currency (like BCV/USD) is updated, re-run all dependent formulas."""
        for rate in self:
            currency_name = rate.currency_id.name
            # Find all currencies that use this one in their formula
            dependent_currencies = self.env['res.currency'].search([
                ('x_formula_activa', '=', True),
                ('x_string_formula', 'ilike', currency_name)
            ])
            for dep in dependent_currencies:
                _logger.info("CHAINED UPDATE: %s updated -> recalculating %s", currency_name, dep.name)
                # We use sudo() and ignore 1:1 context here to get the new 'real' rate
                dep.sudo().action_update_rate()
