from app.core.database import Base, SessionLocal, engine
from app.core.real_catalogue_seed import import_real_catalogue
from app.core.seed import seed_initial_data
from app.main import _ensure_catalogue_columns
import app.models  # noqa: F401


def main():
    Base.metadata.create_all(bind=engine)
    _ensure_catalogue_columns()
    db = SessionLocal()
    try:
        seed_initial_data(db)
        res = import_real_catalogue(db)
        print("IMPORT RESULT:", res)
    finally:
        db.close()


if __name__ == "__main__":
    main()
