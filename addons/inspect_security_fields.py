
print("\n--- RES USERS FIELDS ---")
user = env['res.users'].search([], limit=1)
print([f for f in user._fields.keys() if "pin" in f or "pass" in f])
print("-------------------------\n")

print("\n--- HR EMPLOYEE FIELDS ---")
if 'hr.employee' in env:
    emp = env['hr.employee'].search([], limit=1)
    if emp:
        print([f for f in emp._fields.keys() if "pin" in f or "pass" in f])
print("-------------------------\n")
