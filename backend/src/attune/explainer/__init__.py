"""Paper explainer: turn an uploaded PDF into a short, narrated, 3Blue1Brown-style animated video.

An agent (a LangGraph state machine driving gpt-oss-120b on Groq through LangChain) reads the
paper, picks out what matters most and writes a storyboard. Deterministic checks and a critic
pass hold every scene to what the paper actually says, and send it back for revision when it
drifts. The storyboard is data, never code: fixed ManimGL scene templates animate it, Piper
reads the narration, and ffmpeg puts picture, voice and captions together.

Install with the ``explainer`` extra and have ``ffmpeg`` on PATH. The pure logic in
:mod:`attune.explainer.models`, :mod:`attune.explainer.checks` and :mod:`attune.explainer.captions`
needs nothing beyond the base install.
"""
