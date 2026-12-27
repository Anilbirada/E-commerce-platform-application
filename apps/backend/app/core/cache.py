import json
import threading
import time
from typing import Any, Optional

from app.core.config import get_settings

settings = get_settings()

_lock = threading.Lock()
_mem_store: dict[str, tuple[float, Any]] = {}
_hits = 0
_misses = 0
_redis_client = None
_redis_checked = False


def _get_redis():
    global _redis_client, _redis_checked
    if _redis_checked:
        return _redis_client
    _redis_checked = True
    try:
        import redis

        client = redis.from_url(
            settings.REDIS_URL,
            socket_connect_timeout=0.15,
            socket_timeout=0.15,
            decode_responses=True,
        )
        client.ping()
        _redis_client = client
    except Exception:
        _redis_client = None
    return _redis_client


def cache_get(key: str) -> Optional[Any]:
    global _hits, _misses
    r = _get_redis()
    if r is not None:
        try:
            raw = r.get(key)
            if raw is not None:
                _hits += 1
                return json.loads(raw)
            _misses += 1
            return None
        except Exception:
            pass
    now = time.monotonic()
    with _lock:
        entry = _mem_store.get(key)
        if not entry:
            _misses += 1
            return None
        expires_at, val = entry
        if expires_at < now:
            _mem_store.pop(key, None)
            _misses += 1
            return None
        _hits += 1
        return val


def cache_set(key: str, value: Any, ttl_seconds: int = 60) -> None:
    r = _get_redis()
    if r is not None:
        try:
            r.setex(key, ttl_seconds, json.dumps(value, default=str))
            return
        except Exception:
            pass
    with _lock:
        if len(_mem_store) > 600:
            now = time.monotonic()
            expired = [k for k, (exp, _) in _mem_store.items() if exp < now]
            for k in expired:
                _mem_store.pop(k, None)
        _mem_store[key] = (time.monotonic() + ttl_seconds, value)


def cache_invalidate_prefix(prefix: str) -> None:
    prefixes = [prefix]
    if prefix in {"products:public:", "categories:", "settings:", "inventory:"}:
        prefixes.extend(["bff:", "trending:", "homepage:"])
    r = _get_redis()
    if r is not None:
        try:
            for pfx in prefixes:
                for k in r.scan_iter(match=f"{pfx}*"):
                    r.delete(k)
        except Exception:
            pass
    with _lock:
        keys = [k for k in _mem_store if any(k.startswith(pfx) for pfx in prefixes)]
        for k in keys:
            _mem_store.pop(k, None)


def cache_stats() -> dict[str, Any]:
    with _lock:
        total = _hits + _misses
        return {
            "backend": "redis" if _redis_client is not None else "in_memory",
            "entries": len(_mem_store),
            "hits": _hits,
            "misses": _misses,
            "hit_rate_pct": round((_hits / total) * 100.0, 2) if total else 0.0,
        }
