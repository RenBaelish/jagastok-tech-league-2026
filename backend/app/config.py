from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "JagaStok API"
    api_prefix: str = "/api/v1"
    database_url: str
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 720
    gemini_api_key: str = ""
    gemini_api_keys: str = ""
    gemini_model: str = "gemini-helium"
    gemini_timeout_seconds: int = 55
    demo_manager_email: str
    demo_manager_password: str
    demo_manager_name: str = "Budi Santoso"
    default_store_id: str = "STORE-01"
    cors_origins: str = "http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001,https://jagastok.biz.id"
    audit_rate_limit_requests: int = 10
    audit_rate_limit_window_seconds: int = 60


def get_cors_origin_list(raw_origins: str) -> list[str]:
    return [origin.strip() for origin in raw_origins.split(",") if origin.strip()]


def get_gemini_api_keys() -> list[str]:
    keys: list[str] = []
    for raw in settings.gemini_api_keys.split(","):
        cleaned = raw.strip()
        if cleaned and cleaned not in keys:
            keys.append(cleaned)
    single = settings.gemini_api_key.strip()
    if single and single not in keys:
        keys.insert(0, single)
    return keys


settings = Settings()
