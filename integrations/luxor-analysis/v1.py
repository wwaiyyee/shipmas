"""Fixed queue analysis. All inputs are unverified, redacted JSON."""
import json
import statistics
import sys
from datetime import datetime


def parse_time(value):
    if not isinstance(value, str) or not value.endswith("Z"):
        raise ValueError("UTC required")
    return datetime.fromisoformat(value[:-1] + "+00:00")


def analyze(data):
    if set(data) != {"reports", "asOf"}:
        raise ValueError("Unexpected fields")
    reference = parse_time(data["asOf"])
    rows = data["reports"]
    if not isinstance(rows, list) or not 2 <= len(rows) <= 3:
        raise ValueError("Expected two or three reports")
    counts = []
    for row in rows:
        if set(row) != {"count", "observedAt"}:
            raise ValueError("Unexpected evidence")
        value = row["count"]
        if type(value) is not int or not 0 <= value <= 10000:
            raise ValueError("Invalid count")
        age = (reference - parse_time(row["observedAt"])).total_seconds()
        if age < -30:
            raise ValueError("Future report")
        if age <= 900:
            counts.append(value)
    low = min(counts, default=None)
    high = max(counts, default=None)
    spread = high - low if counts else None
    verdict = "INSUFFICIENT"
    if len(counts) >= 2:
        verdict = "CONSISTENT" if spread <= 2 else "CONTRADICTORY"
    return dict(count=len(counts), min=low, max=high, spread=spread,
                median=statistics.median(counts) if counts else None,
                fresh=len(counts) == len(rows), verdict=verdict)


if __name__ == "__main__":
    print(json.dumps(analyze(json.loads(sys.argv[1])), allow_nan=False))
