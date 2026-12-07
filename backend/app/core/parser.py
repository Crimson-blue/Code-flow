import re
from pathlib import Path
from typing import Dict, List, Set, Tuple
import tree_sitter_python as tspython
import tree_sitter_javascript as tsjavascript
import tree_sitter_typescript as tstypescript
from tree_sitter import Language, Parser

PY_LANGUAGE = Language(tspython.language())
JS_LANGUAGE = Language(tsjavascript.language())
TS_LANGUAGE = Language(tstypescript.language_typescript())
TSX_LANGUAGE = Language(tstypescript.language_tsx())

PARSERS = {
    ".py": Parser(PY_LANGUAGE),
    ".js": Parser(JS_LANGUAGE),
    ".jsx": Parser(JS_LANGUAGE),
    ".ts": Parser(TS_LANGUAGE),
    ".tsx": Parser(TSX_LANGUAGE),
}

EXTERNAL_SINK_RULES: List[Tuple[str, str, Set[str]]] = [
    (
        "ext:Database",
        "SQL / NoSQL Database",
        {
            "sqlite3",
            "psycopg2",
            "psycopg",
            "sqlalchemy",
            "pymongo",
            "motor",
            "asyncpg",
            "mysql",
            "prisma",
            "mongoose",
            "sequelize",
            "typeorm",
            "knex",
            "pg",
            "redis",
        },
    ),
    (
        "ext:External_HTTP",
        "External HTTP / AI APIs",
        {
            "requests",
            "httpx",
            "urllib",
            "aiohttp",
            "axios",
            "node-fetch",
            "got",
            "openai",
            "anthropic",
            "stripe",
            "twilio",
        },
    ),
    (
        "ext:Cloud_Storage",
        "Cloud Storage / Buckets",
        {
            "boto3",
            "botocore",
            "google.cloud.storage",
            "@aws-sdk/client-s3",
            "azure.storage",
            "cloudinary",
        },
    ),
    (
        "ext:OS_Shell",
        "OS Shell & Filesystem",
        {
            "subprocess",
            "os.system",
            "shutil",
            "child_process",
            "fs",
            "fs/promises",
        },
    ),
]

SECRET_PATTERNS = [
    re.compile(r"""(?i)(api_key|secret_key|password|passwd|auth_token|private_key)\s*[:=]\s*['"][A-Za-z0-9_\-]{12,}['"]"""),
    re.compile(r"""sk-[A-Za-z0-9]{20,}"""),
    re.compile(r"""ghp_[A-Za-z0-9]{20,}"""),
    re.compile(r"""AKIA[0-9A-Z]{16}"""),
]


def _classify_external_sink(token: str) -> Tuple[str, str] | None:
    lower_tok = token.lower()
    for sink_id, label, keywords in EXTERNAL_SINK_RULES:
        for kw in keywords:
            if lower_tok == kw or lower_tok.startswith(f"{kw}.") or lower_tok.startswith(f"{kw}/"):
                return sink_id, label
    return None


def _resolve_relative_import(current_file: str, module_spec: str, all_file_paths: Set[str]) -> str | None:
    """
    Resolves Python relative/dotted imports and JS/TS relative imports to repository file paths.
    """
    current_dir = Path(current_file).parent

    # JS / TS relative imports: ./utils/helper or ../db
    if module_spec.startswith("."):
        raw_target = (current_dir / module_spec).as_posix()
        # Normalize .. segments
        parts: List[str] = []
        for part in raw_target.split("/"):
            if part in ("", "."):
                continue
            if part == "..":
                if parts:
                    parts.pop()
            else:
                parts.append(part)
        base = "/".join(parts)

        candidates = [
            base,
            f"{base}.py",
            f"{base}.ts",
            f"{base}.tsx",
            f"{base}.js",
            f"{base}.jsx",
            f"{base}/__init__.py",
            f"{base}/index.ts",
            f"{base}/index.tsx",
            f"{base}/index.js",
            f"{base}/index.jsx",
        ]
        for cand in candidates:
            if cand in all_file_paths:
                return cand
        return None

    # Python dotted imports: app.core.parser or src.auth
    as_slash = module_spec.replace(".", "/")
    py_candidates = [
        f"{as_slash}.py",
        f"{as_slash}/__init__.py",
        f"src/{as_slash}.py",
        f"backend/{as_slash}.py",
    ]
    for cand in py_candidates:
        if cand in all_file_paths:
            return cand

    # Suffix match for monorepo roots (e.g. "core.parser" -> "backend/app/core/parser.py")
    suffix = f"/{as_slash}.py"
    for path in all_file_paths:
        if path.endswith(suffix):
            return path

    return None


def parse_file_ast(file_info: Dict, all_file_paths: Set[str]) -> Dict:
    """
    Uses Tree-sitter to extract definitions, internal imports, external boundary sinks,
    and static security flags with exact line numbers.
    """
    ext = file_info["ext"]
    code = file_info["code"]
    rel_path = file_info["path"]
    code_bytes = code.encode("utf-8")
    parser = PARSERS.get(ext)

    definitions: List[Dict] = []
    raw_imports: List[Dict] = []
    external_sinks: Dict[str, str] = {}
    security_flags: List[str] = []

    if parser:
        tree = parser.parse(code_bytes)
        root = tree.root_node

        def get_text(node) -> str:
            return code_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="ignore")

        def walk(node):
            ntype = node.type
            start_line = node.start_point[0] + 1
            end_line = node.end_point[0] + 1

            # --- Definitions ---
            if ntype in ("function_definition", "class_definition", "function_declaration", "class_declaration"):
                name_node = node.child_by_field_name("name")
                if name_node:
                    definitions.append(
                        {
                            "name": get_text(name_node),
                            "kind": "class" if "class" in ntype else "function",
                            "start_line": start_line,
                            "end_line": end_line,
                        }
                    )
            elif ntype == "lexical_declaration":
                # Arrow functions: const handler = async () => {}
                for child in node.children:
                    if child.type == "variable_declarator":
                        name_node = child.child_by_field_name("name")
                        val_node = child.child_by_field_name("value")
                        if name_node and val_node and val_node.type in ("arrow_function", "function_expression"):
                            definitions.append(
                                {
                                    "name": get_text(name_node),
                                    "kind": "function",
                                    "start_line": start_line,
                                    "end_line": end_line,
                                }
                            )

            # --- Python Imports ---
            if ntype == "import_statement":
                text = get_text(node)
                for part in text.replace("import ", "").split(","):
                    mod = part.strip().split(" as ")[0].strip()
                    if mod:
                        raw_imports.append({"module": mod, "symbols": [mod.split(".")[-1]]})
            elif ntype == "import_from_statement":
                mod_node = node.child_by_field_name("module_name")
                mod_name = get_text(mod_node) if mod_node else ""
                text = get_text(node)
                symbols = []
                if " import " in text:
                    rhs = text.split(" import ", 1)[1].strip("()")
                    symbols = [s.strip().split(" as ")[0].strip() for s in rhs.split(",") if s.strip()]
                if mod_name:
                    raw_imports.append({"module": mod_name, "symbols": symbols})

            # --- JS / TS Imports ---
            elif ntype == "import_statement" or (ntype == "call_expression" and "require(" in get_text(node)):
                text = get_text(node)
                match = re.search(r"""['"]([^'"]+)['"]""", text)
                if match:
                    mod_spec = match.group(1)
                    sym_match = re.search(r"""import\s+\{([^}]+)\}""", text)
                    symbols = (
                        [s.strip().split(" as ")[0] for s in sym_match.group(1).split(",")]
                        if sym_match
                        else [mod_spec.split("/")[-1]]
                    )
                    raw_imports.append({"module": mod_spec, "symbols": symbols})

            # --- Call Expressions (Security & External Sinks) ---
            elif ntype in ("call", "call_expression"):
                call_text = get_text(node)
                func_node = node.child_by_field_name("function")
                func_name = get_text(func_node) if func_node else ""

                if func_name in ("eval", "exec"):
                    security_flags.append(f"Dangerous dynamic execution `{func_name}()` on line {start_line}")
                if "subprocess" in func_name and "shell=True" in call_text:
                    security_flags.append(f"Command injection risk (`shell=True`) on line {start_line}")
                if func_name in ("fetch", "axios", "axios.get", "axios.post", "requests.get", "requests.post", "httpx.get", "httpx.post"):
                    external_sinks["ext:External_HTTP"] = "External HTTP / AI APIs"
                if any(db_call in func_name for db_call in (".execute(", "sqlite3.connect", "mongoose.connect", "create_engine")):
                    external_sinks["ext:Database"] = "SQL / NoSQL Database"
                if any(fs_call in func_name for fs_call in ("fs.writeFile", "fs.readFile", "open(")) and "open(" not in func_name:
                    external_sinks["ext:OS_Shell"] = "OS Shell & Filesystem"

            for child in node.children:
                walk(child)

        walk(root)

    # Line-by-line security heuristics (secrets & raw SQL string interpolation)
    for idx, line in enumerate(code.splitlines(), start=1):
        stripped = line.strip()
        if stripped.startswith(("#", "//")):
            continue
        for pat in SECRET_PATTERNS:
            if pat.search(line) and "example" not in line.lower() and "placeholder" not in line.lower():
                security_flags.append(f"Potential hardcoded secret/credential on line {idx}")
                break
        if re.search(r"""(SELECT|INSERT|UPDATE|DELETE)\s+.+(\%s|\{\w+\}|\+\s*\w+)""", line, re.IGNORECASE):
            if "f\"" in line or "f'" in line or "`" in line or "%" in line:
                security_flags.append(f"Potential raw SQL string interpolation on line {idx}")

    # Resolve internal imports vs external sinks
    internal_edges: Dict[str, Set[str]] = {}
    for imp in raw_imports:
        mod = imp["module"]
        syms = imp["symbols"]
        sink = _classify_external_sink(mod)
        if sink:
            external_sinks[sink[0]] = sink[1]
            continue

        resolved = _resolve_relative_import(rel_path, mod, all_file_paths)
        if resolved and resolved != rel_path:
            internal_edges.setdefault(resolved, set()).update(syms)

    # Deduplicate security flags
    unique_flags = list(dict.fromkeys(security_flags))
    risk_score = min(len(unique_flags), 5)

    return {
        "definitions": definitions,
        "internal_imports": {k: sorted(list(v)) for k, v in internal_edges.items()},
        "external_sinks": external_sinks,
        "security_flags": unique_flags,
        "risk_score": risk_score,
    }