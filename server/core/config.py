"""
Re-exports Kultura's single pydantic-settings singleton under core/ so registry-
and docker-discovery code imports settings from the same place as the registry,
without a second, divergent Settings class.
"""

from config import Settings, settings


def get_settings() -> Settings:
    return settings


__all__ = ["settings", "get_settings", "Settings"]
