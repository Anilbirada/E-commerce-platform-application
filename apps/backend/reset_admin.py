#!/usr/bin/env python3
"""
Script to reset admin password or create a new admin user.
"""
import sys
import io
import argparse
import getpass
from sqlalchemy import select

# Fix encoding for Windows console
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.auth import User, Role, UserRole


def reset_or_create_admin(
    email: str = "admin@rsr.local",
    mobile: str = "9000000000",
    password: str = "",
    full_name: str = "RSR Admin",
) -> dict:
    """Create or reset admin user password."""
    db = SessionLocal()
    try:
        # Check if admin already exists
        existing = db.execute(
            select(User).where(User.email == email)
        ).scalar_one_or_none()

        if existing:
            # Update password
            existing.password_hash = hash_password(password)
            existing.is_staff = True
            existing.is_active = True
            
            # Ensure super_admin role
            super_admin_role = db.execute(
                select(Role).where(Role.name == "super_admin")
            ).scalar_one_or_none()
            
            if super_admin_role:
                # Check if role already assigned
                role_assigned = db.execute(
                    select(UserRole).where(
                        (UserRole.user_id == existing.id) & 
                        (UserRole.role_id == super_admin_role.id)
                    )
                ).scalar_one_or_none()
                
                if not role_assigned:
                    db.add(UserRole(user_id=existing.id, role_id=super_admin_role.id))
            
            db.commit()
            
            return {
                "status": "updated",
                "user_id": existing.id,
                "email": existing.email,
                "password": password,
                "message": "Password reset successfully",
            }

        # Get super_admin role
        super_admin_role = db.execute(
            select(Role).where(Role.name == "super_admin")
        ).scalar_one_or_none()

        if not super_admin_role:
            return {
                "status": "error",
                "message": "super_admin role not found. Run migrations first!",
            }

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

        return {
            "status": "created",
            "user_id": admin_user.id,
            "email": email,
            "mobile": mobile,
            "full_name": full_name,
            "password": password,
        }

    except Exception as e:
        db.rollback()
        return {
            "status": "error",
            "message": str(e),
        }
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Create or reset an admin user.")
    parser.add_argument("--email", required=True, help="Admin email address")
    parser.add_argument("--mobile", required=True, help="Admin mobile number")
    parser.add_argument("--full-name", required=True, help="Admin display name")
    args = parser.parse_args()

    password = getpass.getpass("Admin password: ")
    confirmation = getpass.getpass("Confirm admin password: ")
    if not password:
        parser.error("Admin password cannot be empty.")
    if password != confirmation:
        parser.error("Admin passwords do not match.")

    result = reset_or_create_admin(
        email=args.email,
        mobile=args.mobile,
        password=password,
        full_name=args.full_name,
    )

    print("\n" + "="*60)
    print("ADMIN CREDENTIALS - RSR E-COMMERCE PLATFORM")
    print("="*60)
    
    if result["status"] in ["created", "updated"]:
        print("[SUCCESS] Operation completed: " + result.get("message", result["status"]))
        print("")
        print("Login Details:")
        print("-" * 60)
        print("Email:    " + result['email'])
        print("Password: entered locally and not displayed")
        print("Mobile:   " + result.get('mobile', 'N/A'))
        print("User ID:  " + str(result.get('user_id', 'N/A')))
    else:
        print("[ERROR] " + result.get("message", "Unknown error"))
    
    print("="*60)
