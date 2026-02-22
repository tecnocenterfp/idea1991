
config = env['pos.config'].search([], limit=1)
print(f"Config: {config.name}")
print(f"Basic Employees: {config.basic_employee_ids.mapped('name')}")
print(f"Users for these employees: {config.basic_employee_ids.mapped('user_id').mapped('name')}")
