from collections import deque
from contextvars import ContextVar
import logging
import threading
import time
from typing import Any, Dict

from sqlalchemy import event
from sqlalchemy.engine import Engine

from app.core.cache import cache_stats

logger = logging.getLogger("adhya.perf")

_req_db_ms: ContextVar[float] = ContextVar("req_db_ms", default=0.0)
_req_db_count: ContextVar[int] = ContextVar("req_db_count", default=0)

_metrics_lock = threading.Lock()
_latencies_ms: deque[float] = deque(maxlen=1000)
_total_requests = 0
_error_requests = 0
_slow_requests = 0
_slow_queries = 0


def reset_request_db_metrics() -> None:
    _req_db_ms.set(0.0)
    _req_db_count.set(0)


def get_request_db_metrics() -> tuple[float, int]:
    return _req_db_ms.get(), _req_db_count.get()


def record_request_metric(elapsed_ms: float, status_code: int) -> None:
    global _total_requests, _error_requests, _slow_requests
    with _metrics_lock:
        _total_requests += 1
        if status_code >= 500:
            _error_requests += 1
        if elapsed_ms > 500.0:
            _slow_requests += 1
        _latencies_ms.append(elapsed_ms)


def attach_db_telemetry(engine: Engine) -> None:
    @event.listens_for(engine, "before_cursor_execute")
    def _before_cursor_execute(conn, _cursor, _statement, _parameters, _context, _executemany):
        conn.info.setdefault("_q_start", []).append(time.perf_counter())

    @event.listens_for(engine, "after_cursor_execute")
    def _after_cursor_execute(conn, _cursor, statement, _parameters, _context, _executemany):
        global _slow_queries
        starts = conn.info.get("_q_start")
        if not starts:
            return
        dur_ms = (time.perf_counter() - starts.pop()) * 1000.0
        _req_db_ms.set(_req_db_ms.get() + dur_ms)
        _req_db_count.set(_req_db_count.get() + 1)
        if dur_ms > 100.0:
            with _metrics_lock:
                _slow_queries += 1
            logger.warning("Slow SQL (%.1fms): %.160s", dur_ms, " ".join(statement.split()))


def get_perf_snapshot() -> Dict[str, Any]:
    with _metrics_lock:
        samples = sorted(_latencies_ms)
        n = len(samples)
        def pct(p: float) -> float:
            if not n:
                return 0.0
            return round(samples[min(n - 1, int(n * p))], 2)

        avg = round(sum(samples) / n, 2) if n else 0.0
        err_rate = round((_error_requests / _total_requests) * 100.0, 2) if _total_requests else 0.0
        return {
            "requests": {
                "total": _total_requests,
                "errors_5xx": _error_requests,
                "error_rate_pct": err_rate,
                "slow_over_500ms": _slow_requests,
                "avg_ms": avg,
                "p50_ms": pct(0.50),
                "p95_ms": pct(0.95),
                "p99_ms": pct(0.99),
            },
            "database": {
                "slow_queries_over_100ms": _slow_queries,
            },
            "cache": cache_stats(),
        }
