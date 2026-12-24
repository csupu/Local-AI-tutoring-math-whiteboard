"""Worked solutions built from rules, so help is available with no AI connected."""

import sympy as sp

from .check import line_solutions, _symbols
from .parse import Unsupported, parse_line, to_sympy

L = sp.latex


def _eq(a, b):
    return f"{L(a)} = {L(b)}"


def _linear(left, right, x):
    steps = []
    a, b = sp.expand(left), sp.expand(right)
    if a != left or b != right:
        steps.append(("Simplify each side.", _eq(a, b)))
    ca, cb = a.coeff(x, 1), b.coeff(x, 1)
    if cb != 0:
        a, b = sp.expand(a - cb * x), sp.expand(b - cb * x)
        steps.append((f"{'Subtract' if cb > 0 else 'Add'} ${L(abs(cb) * x)}$ {'from' if cb > 0 else 'to'} both sides so $"
                      f"{x}$ is only on one side.", _eq(a, b)))
    k, c = a.coeff(x, 1), a.coeff(x, 0)
    if c != 0:
        b = b - c
        a = k * x
        steps.append((f"{'Subtract' if c > 0 else 'Add'} ${L(abs(c))}$ {'from' if c > 0 else 'to'} both sides.", _eq(a, b)))
    if k != 1:
        b = b / k
        steps.append((f"Divide both sides by ${L(k)}$.", _eq(x, b)))
    return steps


def _quadratic(left, right, x):
    steps = []
    p = sp.expand(left - right)
    if right != 0 or sp.expand(left) != left and not left.is_Mul:
        steps.append(("Move everything to one side so the other side is 0.", _eq(p, 0)))
    a, b, c = (p.coeff(x, n) for n in (2, 1, 0))
    roots = sp.solve(p, x)
    listing = " \\quad\\text{or}\\quad ".join(_eq(x, r) for r in roots)
    if all(r.is_rational for r in roots):
        factored = sp.factor(p)
        if factored != left:
            steps.append((f"Factor. You need two numbers that multiply to ${L(a * c)}$ and add to ${L(b)}$." if b != 0 and c != 0
                          else "Factor.", _eq(factored, 0)))
        steps.append(("A product is 0 only when one of its factors is 0, so solve each factor.", listing))
        return steps
    disc = b ** 2 - 4 * a * c
    steps.append((f"This does not factor over the integers, so use the quadratic formula with $a={L(a)}$, $b={L(b)}$, $c={L(c)}$.",
                  f"{x} = \\frac{{-({L(b)}) \\pm \\sqrt{{({L(b)})^2 - 4({L(a)})({L(c)})}}}}{{2({L(a)})}}"))
    steps.append(("Work out the number under the root." + (" It is negative, so the solutions are complex." if disc < 0 else ""),
                  f"b^2 - 4ac = {L(disc)}"))
    steps.append(("Simplify.", listing))
    return steps


def _absolute_or_general(line, x, defs):
    solutions = line_solutions(line, x, defs)
    if solutions == sp.S.EmptySet:
        return [("No value makes this true.", "\\text{no solution}")]
    if isinstance(solutions, sp.FiniteSet):
        listing = " \\quad\\text{or}\\quad ".join(_eq(x, v) for v in sorted(solutions, key=sp.default_sort_key))
        return [("Isolate the variable, then test each value in the original equation.", listing)]
    return [("The solution is a set of values.", f"{x} \\in {L(solutions)}")]


def solve(text, previous=()):
    """Solve one line, or a system when several equations are given."""
    line = parse_line(text)
    if line["kind"] == "expr":
        value = to_sympy(line["parts"][0][0])
        simple = sp.simplify(value)
        out = [("Simplify.", L(simple))]
        if simple.is_polynomial() and simple.free_symbols and sp.factor(simple) != simple:
            out.append(("It can also be written in factored form.", L(sp.factor(simple))))
        return {"steps": [{"note": n, "latex": t} for n, t in out], "answer": L(simple)}
    rows = line["parts"]
    symbols = _symbols(rows, {})
    if len(symbols) > 1 and len(rows) >= len(symbols):
        found = sp.solve([to_sympy(r[0]) - to_sympy(r[2]) for r in rows], sorted(symbols, key=str), dict=True)
        text = " \\quad\\text{or}\\quad ".join("(" + ",\\ ".join(_eq(k, v) for k, v in s.items()) + ")" for s in found) or "\\text{no solution}"
        return {"steps": [{"note": "Eliminate one unknown, solve for the other, then substitute back.", "latex": text}], "answer": text}
    if len(symbols) != 1:
        raise Unsupported("I can solve for one unknown, or a system with enough equations.")
    x = symbols.pop()
    row = rows[0]
    steps = None
    if len(rows) == 1 and len(row) == 3 and row[1] == "=":
        left, right = to_sympy(row[0]), to_sympy(row[2])
        diff = sp.expand(left - right)
        if diff.is_polynomial(x):
            degree = sp.degree(diff, x) if diff.has(x) else 0
            steps = _linear(left, right, x) if degree == 1 else _quadratic(left, right, x) if degree == 2 else None
    steps = steps or _absolute_or_general(line, x, {})
    return {"steps": [{"note": n, "latex": t} for n, t in steps], "answer": steps[-1][1] if steps else text}
