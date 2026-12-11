"""
Central configuration for the backend.
Loads values from `backend/.env` (if present) and environment variables,
and dynamically detects the machine's active LAN IPv4 address so QR codes
and CORS work even when Wi-Fi DHCP assigns a new IP.
"""
from __future__ import annotations

import ipaddress
import os
import socket
from pathlib import Path
from typing import List


def _load_dotenv() -> None:
    """Minimal .env loader (no external dependency required)."""
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError:
        pass


_load_dotenv()


def _split_csv(value: str) -> List[str]:
    return [v.strip() for v in value.split(",") if v.strip()]


def _local_ipv4_addresses() -> set[str]:
    """Return non-loopback IPv4 addresses bound to local interfaces."""
    ips: set[str] = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            addr = info[4][0]
            if addr and not addr.startswith("127."):
                ips.add(addr)
    except OSError:
        pass
    return ips


def detect_lan_ip() -> str:
    """
    Detect the machine's primary LAN IPv4 address using a non-sending UDP
    socket probe, with a fallback scan of local private IPv4 interfaces.
    """
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass

    # Fallback: prefer RFC1918 private addresses from hostname resolution
    for ip in sorted(_local_ipv4_addresses()):
        try:
            addr = ipaddress.ip_address(ip)
            if addr.is_private and not addr.is_loopback and not addr.is_link_local:
                return ip
        except ValueError:
            continue

    return "127.0.0.1"


class Settings:
    HOST: str = os.getenv("HOST", "0.0.0.0")
    PORT: int = int(os.getenv("PORT", "8000"))
    _CONFIGURED_LAN_IP: str = os.getenv("LAN_IP", "auto").strip()
    TRANSLATION_PROVIDER: str = os.getenv("TRANSLATION_PROVIDER", "real")

    # Allow localhost, 127.0.0.1, private LAN IPs (192.168.x.x, 10.x.x.x,
    # 172.16-31.x.x), and .local mDNS hosts on any port so phones/tablets on
    # the same Wi-Fi never hit "400 Disallowed CORS origin" when DHCP changes IPs.
    CORS_ORIGIN_REGEX: str = os.getenv(
        "CORS_ORIGIN_REGEX",
        r"^https?://("
        r"localhost|127\.0\.0\.1|"
        r"192\.168\.\d{1,3}\.\d{1,3}|"
        r"10\.\d{1,3}\.\d{1,3}\.\d{1,3}|"
        r"172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|"
        r"[a-zA-Z0-9-]+\.local"
        r")(:\d+)?$",
    )

    @property
    def LAN_IP(self) -> str:
        return self.get_lan_ip()

    def get_lan_ip(self) -> str:
        configured = self._CONFIGURED_LAN_IP
        if configured and configured.lower() not in ("auto", "127.0.0.1", "localhost", "0.0.0.0"):
            # If the configured IP is still valid on this machine, honour it;
            # otherwise fall back to auto-detection so stale .env IPs don't break QR codes.
            local_ips = _local_ipv4_addresses()
            if not local_ips or configured in local_ips:
                return configured
        return detect_lan_ip()

    @property
    def CORS_ORIGINS(self) -> List[str]:
        lan_ip = self.get_lan_ip()
        defaults = [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            f"http://{lan_ip}:5173",
        ]
        configured = _split_csv(os.getenv("CORS_ORIGINS", ""))
        seen: list[str] = []
        for origin in [*defaults, *configured]:
            if origin not in seen:
                seen.append(origin)
        return seen

    # Languages and voices supported in the interpreter
    SUPPORTED_LANGUAGES = ["hi", "en"]
    SUPPORTED_VOICES = ["en-IN", "en-US", "en-GB", "hi-IN"]
    SUPPORTED_ENGLISH_VOICES = ["en-IN", "en-US", "en-GB"]
    SUPPORTED_CAPTION_CHOICES = [
        "english",
        "hindi_devanagari",
        "hinglish",
        "original",
        "bilingual_en_hi",
        "bilingual_en_hinglish",
    ]


settings = Settings()
