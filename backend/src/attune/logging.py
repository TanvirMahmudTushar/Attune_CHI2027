"""Privacy-safe logging.

Attune never logs IP addresses, query strings, request bodies or user agents. Access logs record only
method, path, status and latency — enough to operate the service, nothing about the person.
"""

from __future__ import annotations

import logging
import sys

LOGGER_NAME = "attune"


def configure_logging(level: str = "INFO") -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)-7s %(name)s  %(message)s"))
    root = logging.getLogger(LOGGER_NAME)
    root.handlers[:] = [handler]
    root.setLevel(level)
    root.propagate = False
    # Uvicorn's own access log includes client IPs and full query strings: silence it.
    logging.getLogger("uvicorn.access").disabled = True


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(f"{LOGGER_NAME}.{name}")
