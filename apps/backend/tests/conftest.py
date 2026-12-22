import os

# Default pytest runs to local dev_ecommerce.db unless explicitly overridden,
# preventing accidental execution against live Render PostgreSQL from .env.
if "DATABASE_URL" not in os.environ:
    os.environ["DATABASE_URL"] = "sqlite:///./dev_ecommerce.db"
