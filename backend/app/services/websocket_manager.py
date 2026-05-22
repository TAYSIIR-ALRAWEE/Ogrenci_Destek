"""
services/websocket_manager.py

Lightweight singleton managing active WebSocket connections from admin clients.
All backend modules import the shared `manager` instance.
"""

import json
import logging
from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Tracks live WebSocket connections and broadcasts JSON messages to all of them."""

    def __init__(self) -> None:
        self._active: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._active.add(websocket)
        logger.info("WS admin bağlandı — aktif bağlantı: %d", len(self._active))

    def disconnect(self, websocket: WebSocket) -> None:
        self._active.discard(websocket)
        logger.info("WS admin ayrıldı — aktif bağlantı: %d", len(self._active))

    async def broadcast(self, payload: dict) -> None:
        """JSON payload'ını tüm bağlı admin istemcilerine gönderir."""
        if not self._active:
            return
        message = json.dumps(payload, ensure_ascii=False)
        dead: set[WebSocket] = set()
        for ws in list(self._active):
            try:
                await ws.send_text(message)
            except Exception:
                dead.add(ws)
        # Tepki vermeyen bağlantıları temizle
        for ws in dead:
            self._active.discard(ws)


# ── Modül düzeyinde tekil örnek — tüm modüller bunu import eder ──
manager = ConnectionManager()
