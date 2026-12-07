from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.core.rag import rag_engine

router = APIRouter()


class ChatRequest(BaseModel):
    repo_url: str
    commit_sha: str
    question: str


@router.post("/chat")
async def chat_with_codebase(req: ChatRequest):
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")
    result = await rag_engine.query(req.repo_url, req.commit_sha, req.question)
    return result