
user = env['res.users'].browse(5)
user.pin = '1234'
env.cr.commit()
print(f"PIN set for {user.name}")
