"""Offline/local demo: govAgent rails around a local Ollama model tool call. Ollama optional."""
from govagent.extensions.adapters import evidence_pack

print(evidence_pack([{"tool":"local_llm","decision":"allowed","model":"ollama:qwen3:14b"}]))
