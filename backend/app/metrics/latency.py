"""
Latency tracking utilities (Milestone M8 groundwork).

Every stage of the pipeline records a timestamp so a per-utterance latency
breakdown (capture -> VAD -> ASR -> translation -> TTS -> delivery) can be
reported to the client and later aggregated into P50/P95 numbers.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Dict


@dataclass
class LatencyTrace:
    stage_timestamps: Dict[str, float] = field(default_factory=dict)

    def mark(self, stage: str) -> None:
        self.stage_timestamps[stage] = time.perf_counter()

    def durations_ms(self) -> Dict[str, float]:
        """Return ms elapsed between consecutive marked stages, in insertion order."""
        stages = list(self.stage_timestamps.items())
        result: Dict[str, float] = {}
        for i in range(1, len(stages)):
            (prev_name, prev_t), (name, t) = stages[i - 1], stages[i]
            result[f"{prev_name}->{name}"] = round((t - prev_t) * 1000, 2)
        if len(stages) >= 2:
            result["total"] = round((stages[-1][1] - stages[0][1]) * 1000, 2)
        return result
