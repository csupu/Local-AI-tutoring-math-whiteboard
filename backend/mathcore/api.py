"""One entry point for every mathematics operation, used by both editions."""

import sympy as sp

from . import check, explain, practice
from .parse import Unsupported, parse_line, to_sympy

MAX_LINES = 60


def _sample(payload):
    """Points of y = f(x) for drawing a graph; gaps are returned as null."""
    line = parse_line(payload["expr"])
    row = line["parts"][0]
    expr = to_sympy(row[-1])
    free = expr.free_symbols
    if len(free) > 1 or line["kind"] == "none":
        raise Unsupported("I can only graph a function of one variable.")
    var = next(iter(free), sp.Symbol("x"))
    lo, hi = float(payload.get("min", -10)), float(payload.get("max", 10))
    if not (-1e6 <= lo < hi <= 1e6):
        raise Unsupported("That range can't be drawn.")
    count = max(2, min(400, int(payload.get("count", 160))))
    fn = sp.lambdify(var, expr, "math")  # built from our own tree, never from text
    points = []
    for k in range(count + 1):
        px = lo + (hi - lo) * k / count
        try:
            value = float(fn(px))
            points.append([px, value if abs(value) < 1e9 else None])
        except (ValueError, ZeroDivisionError, OverflowError, TypeError):
            points.append([px, None])
    return {"points": points, "latex": sp.latex(expr)}


def _claims(payload):
    """Test answers an AI stated (`x = 4`) against the student's equation."""
    lines = [parse_line(payload["problem"])]
    symbols = check._symbols(lines[0]["parts"], {})
    if len(symbols) != 1 or lines[0]["kind"] != "relation":
        return {"checked": 0, "wrong": []}
    var = symbols.pop()
    truth = check.line_solutions(lines[0], var, {})
    checked = 0
    bad = []
    for text in payload["claims"][:20]:
        try:
            line = parse_line(text)
            if not check._is_answer(line) or any(p[0][1] != str(var) for p in line["parts"]):
                continue
            stated = check.line_solutions(line, var, {})
            verdict = check.compare_sets(truth, stated)
        except (Unsupported, TypeError, NotImplementedError):
            continue
        checked += 1
        if verdict in ("extra", "different"):
            bad.append(text)
    return {"checked": checked, "wrong": bad}


OPS = {
    "check": lambda p: check.check_steps([str(t) for t in p["lines"][:MAX_LINES]]),
    "solve": lambda p: explain.solve(p["latex"]),
    "sample": _sample,
    "claims": _claims,
    "topics": lambda p: practice.topics(),
    "generate": lambda p: practice.generate(p["topic"], p.get("difficulty", 1), int(p.get("seed", 0)), bool(p.get("choices"))),
    "grade": lambda p: practice.grade(p["problem"], str(p["answer"])),
}


def call(op, payload):
    if op not in OPS:
        return {"error": "Unknown operation."}
    try:
        return {"result": OPS[op](payload)}
    except Unsupported as exc:
        return {"error": str(exc)}
    except (KeyError, TypeError, ValueError, NotImplementedError, RecursionError, ZeroDivisionError, AttributeError) as exc:
        return {"error": "I couldn't work that out.", "detail": type(exc).__name__}
