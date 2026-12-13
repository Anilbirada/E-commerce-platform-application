#!/usr/bin/env python3
"""
Script to create a default admin user for the RSR Technologies E-Commerce Platform.
Run this after the backend has started and database is initialized.
"""
import sys
import io
from sqlalchemy import select
from sqlalchemy.orm import Session

# Fix encoding for Windows console
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.auth import User, Role, UserRole


def create_admin_user(
    email: str = "admin@rsr.local",
    mobile: str = "9000000000",
    password: str = "Admin@123456",
    full_name: str = "RSR Admin",
) -> dict:
    """Create or update a super_admin user."""
    db = SessionLocal()
    try:
        # Check if admin already exists
        existing = db.execute(
            select(User).where(User.email == email)
        ).scalar_one_or_none()

        if existing:
            print("[!] Admin user with email '" + email + "' already exists!")
            print("    ID: " + str(existing.id))
            print("    Email: " + existing.email)
            print("    Mobile: " + existing.mobile)
            return {
                "status": "exists",
                "user_id": existing.id,
                "email": existing.email,
                "password": "***",
            }

        # Get super_admin role
        super_admin_role = db.execute(
            select(Role).where(Role.name == "super_admin")
        ).scalar_one_or_none()

        if not super_admin_role:
            print("[ERROR] super_admin role not found. Run migrations first!")
            sys.exit(1)

        # Create new admin user
        admin_user = User(
            email=email,
            mobile=mobile,
            full_name=full_name,
            password_hash=hash_password(password),
            is_active=True,
            is_staff=True,
            email_verified=True,
            mobile_verified=True,
        )
        db.add(admin_user)
        db.flush()

        # Assign super_admin role
        user_role = UserRole(user_id=admin_user.id, role_id=super_admin_role.id)
        db.add(user_role)
        db.commit()

        print("[SUCCESS] Admin user created successfully!")
        print("    ID: " + str(admin_user.id))
        print("    Email: " + email)
        print("    Mobile: " + mobile)
        print("    Full Name: " + full_name)
        print("    Password: " + password)

        return {
            "status": "created",
            "user_id": admin_user.id,
            "email": email,
            "mobile": mobile,
            "full_name": full_name,
            "password": password,
        }

    except Exception as e:
        print("[ERROR] Error creating admin user: " + str(e))
        db.rollback()
        sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    # Default credentials for development
    admin_creds = create_admin_user(
        email="admin@rsr.local",
        mobile="9000000000",
        password="Admin@123456",
        full_name="RSR Admin",
    )

    print("\n" + "="*60)
    print("ADMIN CREDENTIALS")
    print("="*60)
    print("Email:    " + admin_creds['email'])
    print("Password: " + admin_creds['password'])
    if admin_creds['status'] != 'exists':
        print("Mobile:   " + admin_creds.get('mobile', 'N/A'))
    print("="*60)
