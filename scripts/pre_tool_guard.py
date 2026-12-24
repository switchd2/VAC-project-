"""PreToolUse hook guard that blocks destructive commands and secret access."""

from __future__ import annotations

import json
import re
import sys

BLOCKED_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f?\s+/(?:\s|$|\*)", re.IGNORECASE), "Recursive root deletion"),
    (re.compile(r"\b(Remove-Item|ri|del|erase)\b.*(-Recurse|/s).*(\s[A-Za-z]:\\(?:\s|$))", re.IGNORECASE), "Recursive drive deletion"),
    (re.compile(r"\b(cat|type|Get-Content|gc|more|less|head|tail|bat)\b[^\n;|&]*\.env\b(?!\.example)", re.IGNORECASE), "Reading .env file"),
    (re.compile(r"\b(printenv|env|set|Get-ChildItem\s+Env:)\b[^\n;|&]*GEMINI_API_KEY", re.IGNORECASE), "Printing GEMINI_API_KEY"),
    (re.compile(r"\becho\s+(\$|\$\{?|\$env:|%)GEMINI_API_KEY", re.IGNORECASE), "Echoing GEMINI_API_KEY"),
    (re.compile(r"\bgit\s+push\b[^\n;|&]*(--force|-f)\b", re.IGNORECASE), "Force pushing to git"),
    (re.compile(r"\b(cat|type|Get-Content|gc)\b[^\n;|&]*\.(pem|key)\b", re.IGNORECASE), "Reading private key file"),
]


def evaluate_command(command_line: str) -> dict[str, str]:
    """Return a PreToolUse allow/deny decision dict for the given command."""
    for pattern, reason in BLOCKED_PATTERNS:
        if pattern.search(command_line):
            return {
                "decision": "deny",
                "reason": f"Blocked by DigestPDF PreToolUse policy ({reason}).",
            }
    return {"decision": "allow"}


def main() -> int:
    try:
        raw = sys.stdin.read()
        if not raw.strip():
            print(json.dumps({"decision": "allow"}))
            return 0
        payload = json.loads(raw)
        tool_call = payload.get("toolCall") or {}
        args = tool_call.get("args") or {}
        command_line = args.get("CommandLine") or args.get("commandLine") or ""
        if not isinstance(command_line, str):
            command_line = str(command_line)
        print(json.dumps(evaluate_command(command_line)))
    except Exception:
        # Never crash or emit stray stdout on PreToolUse hook errors.
        print(json.dumps({"decision": "allow"}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

