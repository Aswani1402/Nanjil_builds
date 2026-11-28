import os
import sys

# Ensure project root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from apps.api.src.core.config import settings
from apps.api.src.modules.health import router as health_router
from apps.api.src.modules.auth import router as auth_router
from apps.api.src.modules.catalogue import router as catalogue_router
from apps.api.src.modules.vendors import router as vendors_router
from apps.api.src.modules.projects import router as projects_router
from apps.api.src.modules.procurement import router as procurement_router
from apps.api.src.modules.amal import router as amal_router
from apps.api.src.modules.notifications import router as notifications_router
from apps.api.src.modules.admin import router as admin_router
from packages.db.session import init_db

# Initialize database schema on startup
init_db()

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="NanjilBuilds.in — Construction Procurement & Materials Directory Platform for Kanyakumari District",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register Routers under /api/v1
api_v1_prefix = settings.API_V1_STR
app.include_router(health_router, prefix=api_v1_prefix)

@app.get("/")
def root():
    return {
        "name": "NanjilBuilds.in API",
        "status": "online",
        "district": "Kanyakumari",
        "docs": "/docs",
        "api_v1": "/api/v1"
    }
app.include_router(auth_router, prefix=api_v1_prefix)
app.include_router(catalogue_router, prefix=api_v1_prefix)
app.include_router(vendors_router, prefix=api_v1_prefix)
app.include_router(projects_router, prefix=api_v1_prefix)
app.include_router(procurement_router, prefix=api_v1_prefix)
app.include_router(amal_router, prefix=api_v1_prefix)
app.include_router(notifications_router, prefix=api_v1_prefix)
app.include_router(admin_router, prefix=api_v1_prefix)

@app.get("/")
def root():
    return {
        "platform": "NanjilBuilds.in",
        "description": "Construction Materials Directory & Procurement SaaS for Kanyakumari District",
        "documentation": "/docs",
        "health": f"{api_v1_prefix}/health"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("apps.api.src.main:app", host="0.0.0.0", port=8000, reload=True)
