from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ADHYA FANCY GENERAL STORE"
    APP_ENV: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = "dev-insecure-secret-key-change-in-production-64-chars-minimum"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    CORS_ORIGINS: str = "http://localhost:3000,http://localhost:4000,http://localhost:8081"

    DATABASE_URL: str = "sqlite:///./dev_ecommerce.db"
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    STORAGE_BACKEND: str = "local"
    LOCAL_STORAGE_PATH: str = "./storage"
    S3_ENDPOINT_URL: str = ""
    S3_BUCKET_NAME: str = "ecommerce-assets"
    S3_ACCESS_KEY: str = ""
    S3_SECRET_KEY: str = ""
    S3_REGION: str = "ap-south-1"

    PAYMENT_PROVIDER: str = "upi_qr"
    PAYMENT_TEST_MODE: bool = True
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""
    CASHFREE_APP_ID: str = ""
    CASHFREE_SECRET_KEY: str = ""
    CASHFREE_WEBHOOK_SECRET: str = ""

    OTP_TEST_MODE: bool = True
    AI_ASSISTANT_ENABLED: bool = True
    AI_PROVIDER: str = "openai_compatible"
    AI_API_KEY: str = ""
    AI_BASE_URL: str = ""
    AI_MODEL: str = "gpt-4o-mini"

    # Notification Providers (configured strictly via environment variables)
    STOREFRONT_URL: str = "https://adhya-fancy-and-general-store.vercel.app"
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "Adhyafancygeneralstore@gmail.com"
    SMTP_USE_TLS: bool = True
    WHATSAPP_API_URL: str = ""
    WHATSAPP_API_TOKEN: str = ""
    SMS_API_URL: str = ""
    SMS_API_KEY: str = ""

    @property
    def normalized_database_url(self) -> str:
        url = (self.DATABASE_URL or "").strip()
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        if self.APP_ENV.lower() == "production" and url.startswith("sqlite"):
            raise ValueError(
                "SQLite database fallback is prohibited in production. Configure a PostgreSQL DATABASE_URL."
            )
        return url

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
