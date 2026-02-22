
user = env['res.users'].search([('id', '=', 2)])
print(f"User: {user.name}, PIN: {user.pin}")

employees = env['hr.employee'].search([('user_id', '=', 2)])
for emp in employees:
    print(f"Employee: {emp.name}, PIN: {emp.pin}")
