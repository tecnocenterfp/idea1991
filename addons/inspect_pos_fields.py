
config = env['pos.config'].search([], limit=1)
fields = [f for f in config._fields.keys()]
print("\n--- POS CONFIG FIELDS ---")
print([f for f in fields if "user" in f or "employee" in f or "auth" in f])
print("-------------------------\n")
