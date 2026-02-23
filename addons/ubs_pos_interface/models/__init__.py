# 🛑 DEBUG: FORCE CRASH ON UPGRADE
# If Odoo starts without ERRING, it means -u ubs_pos_interface is NOT running.
raise Exception("DEBUG_UPGRADE_IS_RUNNING")

from . import pos_config
from . import res_partner
from . import pos_session
from . import pos_order
from . import ubs_pos_coupon
from . import sale_order
from . import pos_payment
