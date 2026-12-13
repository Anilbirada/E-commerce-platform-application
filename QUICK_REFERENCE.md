# 🔐 ADMIN LOGIN CREDENTIALS - QUICK REFERENCE

## Login Details

```
EMAIL:     admin@rsr.local
PASSWORD:  [REDACTED - configure locally]
MOBILE:    9000000000
ROLE:      Super Admin (Full Access)
```

---

## 🌐 Access URLs

| Service | URL |
|---------|-----|
| **Frontend** | http://localhost:3000 |
| **API Gateway** | http://localhost:4000 |
| **Backend Docs** | http://localhost:8000/docs |
| **API Spec** | http://localhost:8000/redoc |

---

## ✓ System Status

- ✅ Frontend (Next.js) - Running on Port 3000
- ✅ API Gateway (Express) - Running on Port 4000  
- ✅ Backend (FastAPI) - Running on Port 8000
- ✅ Database - Connected
- ✅ Admin User - Created & Active

---

## 🔧 Useful Commands

### Reset Admin Password
```bash
cd apps\backend
.venv\Scripts\python.exe reset_admin.py
```

### View API Documentation
```
http://localhost:8000/docs      (Swagger UI)
http://localhost:8000/redoc     (ReDoc)
```

### Check Service Health
```bash
curl http://localhost:4000/health
curl http://localhost:8000/api/v1/health
```

---

## 📞 Support Docs

- **Full Setup Guide**: ADMIN_CREDENTIALS.md
- **System Status**: SYSTEM_STATUS.md
- **Password Reset**: reset_admin.py

---

**Save this for quick access to admin credentials!**
