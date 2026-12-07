<<<<<<< HEAD
# Code Flow — Next-Gen GitHub Repository Analyser & Architectural Sandbox

**Code Flow** combines deterministic static analysis (Tree-sitter ASTs, NetworkX directed graphs, Git commit history) with local-first or cloud AI (bottom-up multi-lens summarization and AST-chunked RAG) inside an interactive React Flow architectural canvas.

## Architecture Overview
- **Static Analysis Engine (`backend/app/core/parser.py`)**: Extracts imports, definitions with exact line spans, external trust boundaries (`ext:Database`, `ext:External_HTTP`, `ext:Cloud_Storage`, `ext:OS_Shell`), and static security flags using Tree-sitter (`Python`, `JavaScript`, `TypeScript`).
- **Graph Intelligence (`backend/app/core/graph_builder.py`)**: Builds a `networkx.DiGraph`, classifies architectural roles (`entry_point`, `service`, `core_utility`, `ghost_code`), detects circular dependencies via `nx.simple_cycles`, and persists results in SQLite keyed by `(repo_url, commit_sha)`.
- **Multi-Lens AI & RAG (`backend/app/core/summarizer.py`, `rag.py`)**: Synthesizes **ELI5**, **Developer**, and **Architect** summaries bottom-up, generates a 5-step Guided Onboarding Quest, and indexes AST chunks into ChromaDB for citation-backed Q&A—with a full deterministic fallback when offline.
- **Interactive Studio (`frontend/src/`)**: 5 architectural visualizer modes, live "What-If" edge severing, Blast Radius BFS highlighting, and Mermaid.js + Markdown ADR export.

---

## Setup & Running Locally

### 1. Backend Setup
```bash
cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
=======
# Code-flow
A repo analyser tool
>>>>>>> 98610cb58425c1e4838ca0545220443d489060fb
