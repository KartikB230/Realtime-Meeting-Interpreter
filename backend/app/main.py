"""
Application entry point (Milestone M0).

Run with:
    uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

Binding to 0.0.0.0 is what makes phones/laptops on the same LAN able to
reach this server (Section 5 of the technical plan).
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_router
from app.config import settings
from app.websocket.signaling import router as ws_router

app = FastAPI(title="Real-Time Multilingual Meeting Interpreter", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api")
app.include_router(ws_router)


@app.get("/")
async def root():
    return {
        "service": "realtime-meeting-interpreter-backend",
        "status": "running",
        "docs": "/docs",
    }
