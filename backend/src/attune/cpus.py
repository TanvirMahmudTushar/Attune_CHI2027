"""CPU limits inside containers.

Containers see every core of the host but may be given only a share of them (a cgroup quota, as on
Azure Container Apps, Kubernetes or ``docker run --cpus``). Libraries that size their thread pools by
the cores then start far more threads than the quota can run, and the threads take turns: on 2 CPUs of
a 20-core host, embedding the programme took over 8 minutes instead of about one, and every scene of
the paper explainer (ManimGL drawing with software OpenGL, ffmpeg encoding) timed out.
"""

from __future__ import annotations

import os
from pathlib import Path

from attune.logging import get_logger

log = get_logger("cpus")


def cpu_quota(cgroup: Path = Path("/sys/fs/cgroup/cpu.max")) -> int | None:
    """Whole CPUs this container may use (cgroup v2 quota), or None when it is not limited."""
    try:
        quota, period = cgroup.read_text().split()[:2]
        return None if quota == "max" else max(1, round(int(quota) / int(period)))
    except (OSError, ValueError):
        return None


def fit_to_cpu_quota() -> None:
    """Keep this process, and every process it starts, on as many cores as its CPU quota.

    Most libraries (Mesa's software OpenGL, x264, OpenBLAS) size their threads by the cores they may
    run on, so this sizes them all at once. ONNX Runtime does not look: its sessions are given a
    thread count explicitly (see the embedder and the voice).
    """
    n = cpu_quota()
    if not n or not hasattr(os, "sched_setaffinity"):
        return
    cores = sorted(os.sched_getaffinity(0))
    if n < len(cores):
        os.sched_setaffinity(0, cores[:n])
        log.info("CPU quota is %d of %d cores: running on %d", n, len(cores), n)
