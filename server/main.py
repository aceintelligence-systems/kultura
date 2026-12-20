import logging
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from config import settings
from database import init_db
from models import UserModel
from services.auth import get_current_user
from routers import (
    providers_router,
    sessions_router,
    chat_router,
    system_router,
    hub_router,
    auth_router,
    observability_router,
    api_keys_router,
    ledger_router,
    audio_router,
    rag_router,
    mcp_router,
    session_compact_router,
    session_edit_router,
    files_router,
    vram_router,
    sidecars_router,
    integrations_router,
    openai_compat_router,
    model_state_router,
)
from services.orchestrator import orchestrator
from services.joule_meter import joule_meter
from services.model_state import model_state_tracker

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("kultura.gateway")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting Kultura AI Inference Gateway...")
    await init_db()
    await model_state_tracker.hydrate_from_db()
    from services.provider_manager import provider_manager
    provider_manager.schedule_reconciliation()
    orchestrator.start_idle_checker()
    await joule_meter.start_sampling()
    import asyncio
    asyncio.create_task(joule_meter.calibrate_idle_power())
    yield
    # Shutdown
    logger.info("Shutting down Kultura AI Inference Gateway...")
    orchestrator.stop_idle_checker()
    await joule_meter.stop_sampling()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="Zero-Waste VRAM Multi-Provider AI Inference Gateway & Lifecycle Orchestrator",
    lifespan=lifespan,
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Attach Routers
app.include_router(auth_router)
app.include_router(api_keys_router)
app.include_router(observability_router)
app.include_router(ledger_router)
app.include_router(system_router)
app.include_router(providers_router)
app.include_router(vram_router)
app.include_router(sessions_router)
app.include_router(session_compact_router)
app.include_router(session_edit_router)
app.include_router(chat_router)
app.include_router(hub_router)
app.include_router(audio_router)
app.include_router(rag_router)
app.include_router(files_router)
app.include_router(mcp_router)
app.include_router(sidecars_router)
app.include_router(integrations_router)
app.include_router(openai_compat_router)
from routers.hardware import router as hardware_router
app.include_router(model_state_router)
app.include_router(hardware_router)




@app.get("/healthz", tags=["health"])
async def healthz():
    """Liveness probe: verifies the process is running."""
    return {"status": "ok", "app": settings.APP_NAME, "version": settings.VERSION}


@app.get("/readyz", tags=["health"])
async def readyz():
    """Readiness probe: verifies database connectivity and core subsystems."""
    try:
        from database import primary_engine
        from sqlalchemy import text
        from fastapi.responses import JSONResponse

        async with primary_engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        from services.model_health import check_active_chat_template

        template_check = await check_active_chat_template()
        payload = {
            "status": "ready",
            "database": "connected",
            "offline_mode": settings.KULTURA_OFFLINE,
            "environment": settings.ENVIRONMENT,
            "chat_template": template_check,
        }
        if template_check.get("status") == "base_model":
            return JSONResponse(
                status_code=503,
                content={
                    **payload,
                    "status": "not_ready",
                    "reason": "active_model_missing_chat_template",
                },
            )
        return payload
    except Exception as e:
        from fastapi.responses import JSONResponse
        logger.error(f"Readiness check failed: {e}")
        return JSONResponse(status_code=503, content={"status": "not_ready", "error": str(e)})


@app.get("/")
async def root():
    return {
        "app": settings.APP_NAME,
        "version": settings.VERSION,
        "docs": "/docs",
        "supported_providers": ["ollama", "llamacpp", "koboldcpp", "lmstudio", "jan"],
    }


@app.get("/api/models", tags=["providers"])
async def list_models_with_capabilities(
    provider: str | None = None,
    current_user: UserModel = Depends(get_current_user),
):
    """Returns available models with resolved ModelCapabilities across one or all providers."""
    from core.model_capabilities import enrich_model_info
    from services.providers import get_all_providers, get_provider

    if provider:
        p = get_provider(provider)
        return [enrich_model_info(m) for m in await p.list_models()]

    all_models = []
    for p in get_all_providers().values():
        try:
            for m in await p.list_models():
                all_models.append(enrich_model_info(m))
        except Exception:
            continue
    return all_models


@app.get("/api/health")
@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "app": settings.APP_NAME,
        "version": settings.VERSION,
    }


@app.get("/metrics", tags=["observability"])
async def prometheus_metrics():
    """Prometheus exposition format for GPU power, energy, and costs."""
    from fastapi.responses import PlainTextResponse
    sample = joule_meter.read_power_sample()
    pool = joule_meter.get_overhead_pool_summary()
    lines = [
        "# HELP kultura_gpu_power_watts Instantaneous GPU power draw in Watts",
        "# TYPE kultura_gpu_power_watts gauge",
        f'kultura_gpu_power_watts{{method="{sample.method}"}} {sample.power_w}',
        "# HELP kultura_idle_overhead_joules_total Cumulative idle energy consumed in Joules",
        "# TYPE kultura_idle_overhead_joules_total counter",
        f'kultura_idle_overhead_joules_total {pool["idle_energy_j"]}',
        "# HELP kultura_idle_overhead_cost_total Cumulative idle electricity cost in currency",
        "# TYPE kultura_idle_overhead_cost_total counter",
        f'kultura_idle_overhead_cost_total {pool["idle_cost"]}',
        "# HELP kultura_gpu_idle_baseline_watts Calibrated idle power baseline in Watts",
        "# TYPE kultura_gpu_idle_baseline_watts gauge",
        f'kultura_gpu_idle_baseline_watts {pool["idle_power_w"]}',
    ]
    return PlainTextResponse("\n".join(lines) + "\n", media_type="text/plain; version=0.0.4")



if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
