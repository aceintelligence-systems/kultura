from routers.providers import router as providers_router
from routers.sessions import router as sessions_router
from routers.chat import router as chat_router
from routers.system import router as system_router
from routers.hub import router as hub_router
from routers.auth import router as auth_router
from routers.observability import router as observability_router
from routers.api_keys import router as api_keys_router
from routers.ledger import router as ledger_router
from routers.audio import router as audio_router
from routers.rag import router as rag_router
from routers.mcp import router as mcp_router
from routers.session_compact import router as session_compact_router
from routers.session_edit import router as session_edit_router
from routers.files import router as files_router
from routers.vram import router as vram_router
from routers.sidecars import router as sidecars_router
from routers.integrations import router as integrations_router
from routers.openai_compat import router as openai_compat_router
from routers.model_state import router as model_state_router

__all__ = [
    "providers_router",
    "sessions_router",
    "chat_router",
    "system_router",
    "hub_router",
    "auth_router",
    "observability_router",
    "api_keys_router",
    "ledger_router",
    "audio_router",
    "rag_router",
    "mcp_router",
    "session_compact_router",
    "session_edit_router",
    "files_router",
    "vram_router",
    "sidecars_router",
    "integrations_router",
    "openai_compat_router",
    "model_state_router",
]
