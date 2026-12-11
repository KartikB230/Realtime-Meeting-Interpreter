"""
Placeholder for real VAD integration (Milestone M1/M2).

For now this just re-exports the mock EnergyVAD used by the pipeline. When
ready to integrate Silero VAD (https://github.com/snakers4/silero-vad):

    import torch
    model, utils = torch.hub.load(repo_or_dir='snakers4/silero-vad', model='silero_vad')

    class SileroVAD(VoiceActivityDetector):
        def process(self, pcm16_chunk: bytes) -> VADResult:
            ...

and swap it into TranslationPipeline.__init__ in app/translation/pipeline.py.
"""
from app.translation.providers.mock_provider import EnergyVAD  # noqa: F401
