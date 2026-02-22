from odoo import models, fields, api
from datetime import date, timedelta

class UniversalDocumentType(models.Model):
    _name = 'universal.document.type'
    _description = 'Tipo de Documento'

    name = fields.Char(string="Nombre", required=True)
    check_expiration = fields.Boolean(string="Controlar Vencimiento", default=True)
    notify_before_days = fields.Integer(string="Notificar (Días antes)", default=30, help="Días de antelación para la alerta de vencimiento.")

class UniversalDocumentRecord(models.Model):
    _name = 'universal.document.record'
    _description = 'Registro de Documento'
    _inherit = ['mail.thread', 'mail.activity.mixin']

    name = fields.Char(string="Número / Referencia", required=True, tracking=True)
    document_type_id = fields.Many2one('universal.document.type', string="Tipo de Documento", required=True)
    partner_id = fields.Many2one('res.partner', string="Entidad Relacionada", tracking=True)
    
    issue_date = fields.Date(string="Fecha de Emisión")
    expiration_date = fields.Date(string="Fecha de Vencimiento", required=True, tracking=True)
    
    file = fields.Binary(string="Archivo Adjunto", attachment=True)
    filename = fields.Char(string="Nombre de Archivo")
    
    state = fields.Selection([
        ('valid', 'Vigente'),
        ('expiring', 'Por Vencer'),
        ('expired', 'Vencido'),
        ('archived', 'Archivado')
    ], string="Estado", compute='_compute_state', store=True)

    @api.depends('expiration_date')
    def _compute_state(self):
        today = fields.Date.today()
        for doc in self:
            if not doc.expiration_date:
                doc.state = 'valid'
                continue

            days_left = (doc.expiration_date - today).days
            
            if days_left < 0:
                doc.state = 'expired'
            elif days_left <= doc.document_type_id.notify_before_days:
                doc.state = 'expiring'
            else:
                doc.state = 'valid'

    @api.model
    def _cron_check_expirations(self):
        """Cron job to alert about failing documents"""
        today = fields.Date.today()
        # Find documents expiring soon that haven't been archived
        docs_to_check = self.search([('state', '!=', 'archived'), ('expiration_date', '!=', False)])
        
        for doc in docs_to_check:
            days_left = (doc.expiration_date - today).days
            
            # Recompute state
            doc._compute_state()
            
            if days_left == doc.document_type_id.notify_before_days or days_left == 7 or days_left == 0:
                doc.activity_schedule(
                    'mail.mail_activity_data_todo',
                    user_id=self.env.user.id, # Assign to admin or configured user
                    summary=f"Vencimiento de Documento: {doc.name}",
                    note=f"El documento vence en {days_left} días.",
                    date_deadline=doc.expiration_date
                )
