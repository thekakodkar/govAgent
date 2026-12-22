from __future__ import annotations

import os
import re
from typing import Any

_DEFAULT_ENTITIES = ["PERSON", "LOCATION", "PHONE_NUMBER", "EMAIL_ADDRESS", "IBAN_CODE", "CREDIT_CARD"]
_REGEXES = [
    (re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b"), "<IBAN_CODE>"),
    (re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b"), "<EMAIL_ADDRESS>"),
    (re.compile(r"\b\d+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+(?:St|Ave|Rd|Blvd|Street|Road|Lane)\b"), "<LOCATION>"),
    (re.compile(r"\b(?:\d[ -]*?){13,19}\b"), "<CREDIT_CARD>"),
    (re.compile(r"\b\+?\d[\d .-]{7,}\d\b"), "<PHONE_NUMBER>"),
    # Heuristic person names in regex mode. Presidio mode is more precise.
    (re.compile(r"\b[A-Z][a-z]+ [A-Z][a-z]+\b"), "<PERSON>"),
]

class PrivacyGuard:
    """Article 9 PII redaction. Regex by default, Presidio opt-in.

    Set GOVAGENT_PRIVACY_BACKEND=presidio to use Presidio/spaCy. Default
    avoids a 400MB model download on first run.
    """
    def __init__(self, policy: Any):
        self.last_execution_had_pii = False
        self.analyzer = None
        self.anonymizer = None
        entities = list(_DEFAULT_ENTITIES)
        oversight = getattr(policy, "oversight", None) or {}
        privacy_cfg = oversight.get("privacy") if isinstance(oversight, dict) else None
        if isinstance(privacy_cfg, dict):
            declared = privacy_cfg.get("target_entities")
            if isinstance(declared, list):
                for item in declared:
                    if item and str(item) not in entities:
                        entities.append(str(item))
        self.target_entities = entities
        backend = os.getenv("GOVAGENT_PRIVACY_BACKEND", "regex").lower()
        if backend == "presidio":
            from presidio_analyzer import AnalyzerEngine, Pattern, PatternRecognizer
            from presidio_anonymizer import AnonymizerEngine
            self.analyzer = AnalyzerEngine()
            self.anonymizer = AnonymizerEngine()
            address_regex = r"\d+\s+[A-Z][a-z]+\s+(St|Ave|Rd|Blvd|Street|Road|Lane)"
            pattern = Pattern(name="address_pattern", regex=address_regex, score=0.8)
            recognizer = PatternRecognizer(supported_entity="LOCATION", patterns=[pattern])
            self.analyzer.registry.add_recognizer(recognizer)
    def redact_task(self, text: str) -> str:
        if self.analyzer is not None and self.anonymizer is not None:
            results = self.analyzer.analyze(text=text, entities=self.target_entities, language="en")
            self.last_execution_had_pii = bool(results)
            return self.anonymizer.anonymize(text=text, analyzer_results=results).text  # type: ignore[arg-type]
        out = text
        for regex, repl in _REGEXES:
            out = regex.sub(repl, out)
        self.last_execution_had_pii = out != text
        return out
    def anonymize(self, text: str) -> str:
        return self.redact_task(text)
