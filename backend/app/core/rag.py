import hashlib
from typing import Dict, List
import chromadb
from chromadb.utils import embedding_functions
import httpx
from app.config import settings
from app.core.summarizer import _call_llm


class ASTRagEngine:
    def __init__(self):
        self.client = chromadb.PersistentClient(path=settings.CHROMA_DB_PATH)
        self.default_ef = embedding_functions.DefaultEmbeddingFunction()

    def _collection_name(self, repo_url: str, commit_sha: str) -> str:
        digest = hashlib.sha256(f"{repo_url}:{commit_sha}".encode()).hexdigest()[:24]
        return f"cf_{digest}"

    def _chunk_node_by_ast(self, node: Dict) -> List[Dict]:
        """
        Chunks source files along Tree-sitter function/class line spans so citations
        resolve to exact semantic boundaries.
        """
        if node.get("node_type") != "file" or not node.get("code"):
            return []

        lines = node["code"].splitlines()
        defs = node.get("definitions", [])
        chunks: List[Dict] = []

        if defs:
            for d in defs:
                s = max(1, d["start_line"])
                e = min(len(lines), d["end_line"])
                snippet = "\n".join(lines[s - 1 : e])[:2500]
                if snippet.strip():
                    chunks.append(
                        {
                            "text": f"File: {node['id']} | {d['kind']} {d['name']} (lines {s}-{e})\n{snippet}",
                            "file_path": node["id"],
                            "start_line": s,
                            "end_line": e,
                        }
                    )
        else:
            # Fixed-window fallback for top-level scripts without classes/functions
            step = 60
            for idx in range(0, len(lines), step):
                s = idx + 1
                e = min(len(lines), idx + step)
                snippet = "\n".join(lines[idx:e])[:2500]
                if snippet.strip():
                    chunks.append(
                        {
                            "text": f"File: {node['id']} (lines {s}-{e})\n{snippet}",
                            "file_path": node["id"],
                            "start_line": s,
                            "end_line": e,
                        }
                    )
        return chunks

    def index_repository(self, repo_url: str, commit_sha: str, nodes: List[Dict]) -> None:
        col_name = self._collection_name(repo_url, commit_sha)
        try:
            self.client.delete_collection(col_name)
        except Exception:
            pass

        collection = self.client.get_or_create_collection(
            name=col_name,
            embedding_function=self.default_ef,
        )

        docs: List[str] = []
        metadatas: List[Dict] = []
        ids: List[str] = []

        for node in nodes:
            for idx, chunk in enumerate(self._chunk_node_by_ast(node)):
                docs.append(chunk["text"])
                metadatas.append(
                    {
                        "file_path": chunk["file_path"],
                        "start_line": chunk["start_line"],
                        "end_line": chunk["end_line"],
                    }
                )
                ids.append(f"{node['id']}::{chunk['start_line']}::{idx}")

        # Batch upsert into ChromaDB
        batch_size = 100
        for i in range(0, len(docs), batch_size):
            collection.add(
                documents=docs[i : i + batch_size],
                metadatas=metadatas[i : i + batch_size],
                ids=ids[i : i + batch_size],
            )

    async def query(self, repo_url: str, commit_sha: str, question: str) -> Dict:
        col_name = self._collection_name(repo_url, commit_sha)
        try:
            collection = self.client.get_collection(
                name=col_name,
                embedding_function=self.default_ef,
            )
        except Exception:
            return {
                "answer": "Repository index not found in vector store. Please re-analyze the repository first.",
                "citations": [],
            }

        results = collection.query(query_texts=[question], n_results=5)
        docs = results.get("documents", [[]])[0]
        metas = results.get("metadatas", [[]])[0]

        if not docs:
            return {
                "answer": "No relevant AST code chunks matched your query.",
                "citations": [],
            }

        citations = []
        seen = set()
        context_blocks = []
        for doc, meta in zip(docs, metas):
            fp = meta["file_path"]
            line = int(meta["start_line"])
            key = (fp, line)
            if key not in seen:
                seen.add(key)
                citations.append({"file_path": fp, "line": line})
            context_blocks.append(f"[{fp}:{line}]\n{doc}")

        context_str = "\n\n---\n\n".join(context_blocks)
        prompt = f"""You are Code Flow's architectural AI assistant. Answer the user's question strictly using the retrieved AST code snippets below.
Reference file paths and line numbers inline (e.g., `src/auth.py:42`).
Return ONLY valid JSON: {{"answer": "your clear technical explanation"}}

Question: {question}

Retrieved Code Context:
{context_str}"""

        raw_llm = await _call_llm(prompt)
        if raw_llm:
            import json
            try:
                parsed = json.loads(raw_llm)
                if parsed.get("answer"):
                    return {
                        "answer": parsed["answer"].strip(),
                        "citations": citations[:4],
                    }
            except Exception:
                pass

        # Deterministic offline RAG fallback
        top_refs = ", ".join(f"`{c['file_path']}:{c['line']}`" for c in citations[:3])
        preview = docs[0].splitlines()[0] if docs else ""
        fallback_answer = (
            f"Based on AST retrieval, the most relevant code spans are located at {top_refs}. "
            f"Top matching block: {preview}. Click any citation badge below to inspect the exact line in the Code Inspector."
        )
        return {
            "answer": fallback_answer,
            "citations": citations[:4],
        }


rag_engine = ASTRagEngine()