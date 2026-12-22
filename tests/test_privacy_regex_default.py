from govagent.guards.privacy import PrivacyGuard
from govagent.policy import Policy

def test_regex_redacts_iban_without_presidio():
    guard = PrivacyGuard(Policy({"metadata": {"agent_name": "t"}}))
    assert guard.analyzer is None
    assert guard.redact_task("pay FI2112345600000785 now") == "pay <IBAN_CODE> now"
