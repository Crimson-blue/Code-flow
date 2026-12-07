from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.analyze import router as analyze_router
from app.api.chat import router as chat_router
from app.config import settings

app = FastAPI(
    title="Code Flow API",
    description="GitHub Repository Analyser, Security Boundary Mapper & Architectural Sandbox",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(analyze_router, prefix="/api", tags=["Analysis"])
app.include_router(chat_router, prefix="/api", tags=["AST RAG Chat"])


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "service": "code-flow",
        "provider": settings.LLM_PROVIDER,
        "model": settings.LLM_MODEL,
    }