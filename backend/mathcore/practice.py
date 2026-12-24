"""Seeded practice problems. Every answer is recomputed by SymPy before it is returned."""

import random

import sympy as sp

from .check import MISTAKES, _result, compare_sets, is_zero, line_solutions
from .explain import solve
from .parse import Unsupported, parse_line, to_sympy

x, y = sp.symbols("x y")
L = sp.latex


def _nz(r, lo, hi):
    return r.choice([n for n in range(lo, hi + 1) if n])


def _eqn(prompt, equation, answer=None, hints=()):
    """A problem whose answer is the solution set of `equation`."""
    worked = solve(equation)
    return {"prompt": prompt, "latex": equation, "kind": "solve", "answer": answer or worked["answer"],
            "steps": worked["steps"], "hints": list(hints) or [s["note"] for s in worked["steps"][:2]]}


def _expr(prompt, latex, answer, hints, steps=None, form=None):
    return {"prompt": prompt, "latex": latex, "kind": "expr", "answer": L(answer), "form": form,
            "hints": hints, "steps": steps or [{"note": "Answer.", "latex": L(answer)}]}


def arithmetic(r, d):
    a, b, c = r.randint(2, 6 + 4 * d), r.randint(2, 6 + 4 * d), _nz(r, -6 * d, 6 * d)
    text = f"{a} \\cdot {b} {'+' if c > 0 else '-'} {abs(c)}" if d == 1 else f"{a} - {b}\\left({c} + {r.randint(1, 9)}\\right)"
    return _expr("Calculate.", text, to_sympy(parse_line(text)["parts"][0][0]), ["Multiply before you add or subtract.", "Work out parentheses first."])


def fractions(r, d):
    a, b, c, e = r.randint(1, 4 + d), r.randint(2, 5 + 2 * d), r.randint(1, 4 + d), r.randint(2, 5 + 2 * d)
    op = r.choice(["+", "-"] if d == 1 else ["+", "-", "\\cdot", "\\div"])
    text = f"\\frac{{{a}}}{{{b}}} {op} \\frac{{{c}}}{{{e}}}"
    value = to_sympy(parse_line(text)["parts"][0][0])
    hint = {"+": f"Use the common denominator {sp.lcm(b, e)}.", "-": f"Use the common denominator {sp.lcm(b, e)}.",
            "\\cdot": "Multiply the tops and multiply the bottoms.", "\\div": "Dividing by a fraction is multiplying by its reciprocal."}[op]
    return _expr("Calculate and simplify.", text, value, [hint, "Look for a common factor at the end."])


def linear(r, d):
    s, a, b = _nz(r, -9, 9), _nz(r, -9, 9), _nz(r, -12, 12)
    if a in (1, -1):
        a *= 3
    if d == 1:
        left, right = a * x + b, sp.Integer(a * s + b)
        text = f"{L(left)} = {L(right)}"
    elif d == 2:
        c = r.choice([n for n in range(-9, 10) if n not in (0, a)])
        text = f"{L(a * x + b)} = {L(c * x + (a - c) * s + b)}"
    else:
        k, c = r.randint(2, 5), r.choice([n for n in range(-9, 10) if n not in (0, a)])
        text = f"{k}\\left({L(a * x + b)}\\right) = {L(k * c * x + k * ((a - c) * s + b))}"
    return _eqn("Solve for $x$.", text)


def inequalities(r, d):
    s, a, b = _nz(r, -8, 8), _nz(r, -7, 7), _nz(r, -10, 10)
    if a in (1, -1):
        a *= 2
    op = r.choice(["<", ">", "\\le", "\\ge"])
    if d == 3:
        k = r.randint(2, 9)
        text = f"\\left|{L(x + b)}\\right| {op} {k}"
        hints = ["Split the absolute value into two inequalities.", "Less than gives a range between two values; greater than gives two separate ranges."]
        return {**_eqn("Solve for $x$.", text, hints=hints), "answer": _interval(text)}
    c = 0 if d == 1 else _nz(r, -6, 6)
    if c == a:
        c += 1
    text = f"{L(a * x + b)} {op} {L(c * x + (a - c) * s + b)}"
    flip = {"<": ">", ">": "<", "\\le": "\\ge", "\\ge": "\\le"}
    answer = f"x {op if a - c > 0 else flip[op]} {s}"
    return {**_eqn("Solve for $x$.", text, answer, ["Collect the $x$ terms on one side.", "Flip the sign if you divide by a negative number."]),
            "steps": [{"note": f"Collect the $x$ terms on the left: the coefficient is ${a - c}$.", "latex": f"{L((a - c) * x)} {op} {L((a - c) * s)}"},
                      {"note": "Divide." + (" The divisor is negative, so the sign flips." if a - c < 0 else ""), "latex": answer}]}


def _interval(text):
    return "x \\in " + L(line_solutions(parse_line(text), x, {}))


def systems(r, d):
    s, t = _nz(r, -6, 6), _nz(r, -6, 6)
    while True:
        a, b, c, e = (_nz(r, -3 - d, 3 + d) for _ in range(4))
        if a * e - b * c:
            break
    one, two = f"{L(a * x + b * y)} = {a * s + b * t}", f"{L(c * x + e * y)} = {c * s + e * t}"
    if d == 1:
        one = f"y = {L(a * x + t - a * s)}"
        if c + e * a == 0:
            c += 1
            two = f"{L(c * x + e * y)} = {c * s + e * t}"
    return {"prompt": "Solve the system.", "latex": f"{one}, {two}", "lines": [one, two], "kind": "system", "answer": f"x = {s}, y = {t}",
            "hints": ["Substitute one equation into the other." if d == 1 else "Multiply the equations so one unknown has matching coefficients.",
                      "Once you have one value, substitute it back to find the other."],
            "steps": [{"note": "Eliminate one unknown, solve for the other, then substitute back.", "latex": f"x = {s},\\ y = {t}"}]}


def polynomials(r, d):
    a, b, c, e = r.randint(1, d + 1), _nz(r, -9, 9), r.randint(1, d + 1), _nz(r, -9, 9)
    if d == 3:
        text = f"\\left({L(a * x + b)}\\right)\\left({L(x ** 2 + c * x + e)}\\right)"
        value = sp.expand((a * x + b) * (x ** 2 + c * x + e))
    else:
        text = f"\\left({L(a * x + b)}\\right)\\left({L(c * x + e)}\\right)"
        value = sp.expand((a * x + b) * (c * x + e))
    return _expr("Expand and simplify.", text, value, ["Multiply every term in the first parentheses by every term in the second.", "Then collect like terms."], form="expanded")


def factoring(r, d):
    p, q = _nz(r, -9, 9), _nz(r, -9, 9)
    a = 1 if d == 1 else r.randint(2, 3 + d)
    if d == 3 and r.random() < 0.4:
        value = sp.expand((a * x - p) * (a * x + p))
    else:
        value = sp.expand((a * x + p) * (x + q))
    return _expr("Factor completely.", L(value), sp.factor(value),
                 ["Look for a common factor first.", f"Find two numbers that multiply to ${value.coeff(x, 2) * value.coeff(x, 0)}$ and add to ${value.coeff(x, 1)}$."], form="factored")


def quadratics(r, d):
    p, q = _nz(r, -9, 9), _nz(r, -9, 9)
    if d == 1:
        poly = sp.expand((x - p) * (x - q))
    elif d == 2:
        poly = sp.expand((r.randint(2, 4) * x - p) * (x - q))
    else:
        poly = r.randint(1, 3) * x ** 2 + 2 * _nz(r, -5, 5) * x + _nz(r, -9, 9)
    return _eqn("Solve for $x$. Give every solution, including complex ones.", f"{L(poly)} = 0")


def rational(r, d):
    p, q, s = r.sample([n for n in range(-8, 9) if n], 3)
    if d < 3:
        top, bottom = sp.expand((x - p) * (x - q)), sp.expand((x - p) * (x - s)) if d == 2 else x - p
        text = f"\\frac{{{L(top)}}}{{{L(bottom)}}}"
        return _expr("Simplify.", text, sp.cancel(top / bottom), ["Factor the top and the bottom.", "Cancel only whole factors, never single terms."])
    k = _nz(r, 2, 9)
    return _eqn("Solve for $x$. Check for extraneous solutions.", f"\\frac{{{k}}}{{{L(x - p)}}} = \\frac{{{k + _nz(r, 1, 4)}}}{{{L(x - q)}}}",
                hints=["Cross-multiply.", "Check that your answer does not make a denominator 0."])


def radicals(r, d):
    if d == 1:
        k, m = r.randint(2, 7), r.choice([2, 3, 5, 6, 7])
        return _expr("Simplify.", f"\\sqrt{{{k * k * m}}}", k * sp.sqrt(m), ["Look for the largest square number that divides it."])
    s, k = r.randint(1, 9), r.randint(0, 6)
    if d == 2:
        return _eqn("Solve for $x$.", f"\\sqrt{{{L(x + k * k + 2 * k)}}} = {r.randint(2, 9)}", hints=["Square both sides.", "Check your answer in the original equation."])
    # sqrt(x + c) = x - p has one real and usually one extraneous solution
    p = r.randint(1, 4)
    c = (s) ** 2 - (s + p)
    return _eqn("Solve for $x$. Check for extraneous solutions.", f"\\sqrt{{{L(x + c)}}} = {L(x - p)}",
                hints=["Square both sides, then solve the quadratic.", "Squaring can add solutions, so test both."])


def exponents(r, d):
    a, b, c = (r.randint(2, 4 + d) for _ in range(3))
    if d == 1:
        return _expr("Simplify.", f"x^{{{a}}} \\cdot x^{{{b}}}", x ** (a + b), ["When you multiply powers of the same base, add the exponents."])
    if d == 2:
        return _power_problem(r.randint(2, 4), a, r.choice([2, 3]))
    return _expr("Simplify. Use positive exponents.", f"\\frac{{x^{{{a}}} \\cdot x^{{-{b}}}}}{{x^{{{c}}}}}", x ** (a - b - c),
                 ["Subtract the exponent of the bottom from the exponent of the top.", "A negative exponent means one over that power."])


def _power_problem(k, a, n):
    return _expr("Simplify.", f"\\left({k}x^{{{a}}}\\right)^{{{n}}}", k ** n * x ** (a * n),
                 ["The power applies to the number as well as to $x$.", "For a power of a power, multiply the exponents."])


def complex_numbers(r, d):
    a, b, c, e = (_nz(r, -7, 7) for _ in range(4))
    one, two = f"\\left({L(a + b * sp.I)}\\right)", f"\\left({L(c + e * sp.I)}\\right)"
    if d == 1:
        return _expr("Write in the form $a + bi$.", f"{one} + {two}", a + c + (b + e) * sp.I, ["Add the real parts and the imaginary parts separately."])
    if d == 2:
        return _expr("Write in the form $a + bi$.", one + two, sp.expand((a + b * sp.I) * (c + e * sp.I)), ["Expand the parentheses.", "Replace $i^2$ with $-1$."])
    return _expr("Write in the form $a + bi$.", f"\\frac{{{L(a + b * sp.I)}}}{{{L(c + e * sp.I)}}}", sp.expand((a + b * sp.I) * (c - e * sp.I) / (c * c + e * e)),
                 [f"Multiply the top and bottom by the conjugate ${L(c - e * sp.I)}$."])


def logarithms(r, d):
    b, n = r.randint(2, 5), r.randint(2, 4)
    if d == 1:
        return _expr("Evaluate.", f"\\log_{{{b}}}\\left({b ** n}\\right)", sp.Integer(n), [f"Ask what power of {b} gives {b ** n}."])
    if d == 2:
        k = r.randint(1, 5)
        return _eqn("Solve for $x$.", f"{b}^{{{L(x + k)}}} = {b ** (n + 1)}", hints=[f"Write {b ** (n + 1)} as a power of {b}.", "If the bases match, the exponents are equal."])
    k = r.randint(1, 9)
    return _eqn("Solve for $x$.", f"\\log_{{{b}}}\\left({L(x + k)}\\right) = {n}", hints=[f"Rewrite it as ${b}^{{{n}}} = {L(x + k)}$."])


def functions(r, d):
    a, b, c, v = _nz(r, -5, 5), _nz(r, -7, 7), _nz(r, -9, 9), _nz(r, -5, 5)
    f = a * x + b if d == 1 else a * x ** 2 + b * x + c
    if d < 3:
        return _expr(f"Given $f(x) = {L(f)}$, find $f({v})$.", f"f({v})", f.subs(x, v), [f"Replace every $x$ with $({v})$.", "Do the powers before you multiply."])
    g = x + v
    return _expr(f"Given $f(x) = {L(f)}$ and $g(x) = {L(g)}$, find $f(g(x))$.", "f(g(x))", sp.expand(f.subs(x, g)),
                 ["Put the whole of $g(x)$ in place of $x$.", "Then expand and collect like terms."], form="expanded")


def trigonometry(r, d):
    fn, name = r.choice([(sp.sin, "sin"), (sp.cos, "cos"), (sp.tan, "tan")])
    angles = [30, 45, 60] if d == 1 else [120, 135, 150, 210, 225, 240, 300, 315, 330]
    deg = r.choice(angles)
    text = f"\\{name}({deg}^\\circ)" if d < 3 else f"\\{name}\\left({L(sp.pi * sp.Rational(deg, 180))}\\right)"
    return _expr("Give the exact value.", text, fn(sp.pi * deg / 180),
                 ["Use the 30-60-90 or 45-45-90 triangle.", "Find the reference angle, then the sign for that quadrant."])


def geometry(r, d):
    a, b, c = r.choice([(3, 4, 5), (5, 12, 13), (8, 15, 17), (7, 24, 25)])
    k = r.randint(1, d + 1)
    if d == 1:
        return _expr(f"A right triangle has legs {a * k} and {b * k}. Find the hypotenuse.", f"\\sqrt{{{a * k}^2 + {b * k}^2}}", sp.Integer(c * k), ["Use $a^2 + b^2 = c^2$."])
    if d == 2:
        return _expr(f"A right triangle has hypotenuse {c * k} and one leg {a * k}. Find the other leg.", f"\\sqrt{{{c * k}^2 - {a * k}^2}}", sp.Integer(b * k), ["Use $a^2 + b^2 = c^2$ and solve for the missing leg."])
    h = r.randint(2, 9)
    return _expr(f"A cone has radius {a * k} and height {3 * h}. Find its volume in terms of $\\pi$.", "\\frac{1}{3}\\pi r^2 h", sp.pi * (a * k) ** 2 * h, ["$V = \\frac{1}{3}\\pi r^2 h$"])


def statistics(r, d):
    n = 4 + d
    data = [r.randint(1, 12 + 6 * d) for _ in range(n)]
    data[-1] += -sum(data) % n
    if d < 3:
        return _expr("Find the mean of this data.", ", ".join(map(str, data)), sp.Rational(sum(data), n), [f"Add the values, then divide by {n}."])
    white, black = r.randint(2, 6), r.randint(2, 6)
    total = white + black
    return _expr(f"A bag has {white} white and {black} black balls. Two are drawn without replacement. Find the probability that both are white.",
                 f"\\frac{{{white}}}{{{total}}} \\cdot \\frac{{{white - 1}}}{{{total - 1}}}", sp.Rational(white * (white - 1), total * (total - 1)),
                 ["The second draw has one ball fewer.", "Multiply the two probabilities."])


def derivatives(r, d):
    a, b, n = _nz(r, -6, 6), _nz(r, -6, 6), r.randint(2, 3 + d)
    f = a * x ** n + b * x if d == 1 else (a * x + b) ** n if d == 2 else x ** r.randint(1, 3) * r.choice([sp.sin(x), sp.cos(x), sp.exp(x)])
    hint = ["Bring the power down and reduce it by one.", "Use the chain rule.", "Use the product rule."][d - 1]
    return _expr("Differentiate.", f"\\frac{{d}}{{dx}}\\left({L(f)}\\right)", sp.diff(f, x), [hint])


def integrals(r, d):
    a, b, n = _nz(r, -6, 6), _nz(r, -6, 6), r.randint(1, 2 + d)
    f = a * (n + 1) * x ** n + b
    hi = r.randint(1, 3 + d)
    return _expr("Evaluate.", f"\\int_{{0}}^{{{hi}}} \\left({L(f)}\\right) dx", sp.integrate(f, (x, 0, hi)),
                 ["Raise each power by one and divide by the new power.", "Substitute the upper limit, then subtract the lower one."])


# id: (label, course, generator)
TOPICS = {
    "arithmetic": ("Order of operations", "Middle school mathematics", arithmetic),
    "fractions": ("Fractions", "Middle school mathematics", fractions),
    "linear": ("Linear equations", "Algebra 1", linear),
    "inequalities": ("Inequalities", "Algebra 1", inequalities),
    "systems": ("Systems of equations", "Algebra 1", systems),
    "exponents": ("Exponent rules", "Algebra 1", exponents),
    "geometry": ("Triangles and solids", "Geometry", geometry),
    "polynomials": ("Expanding polynomials", "Algebra 2", polynomials),
    "factoring": ("Factoring", "Algebra 2", factoring),
    "quadratics": ("Quadratic equations", "Algebra 2", quadratics),
    "rational": ("Rational expressions", "Algebra 2", rational),
    "radicals": ("Radicals", "Algebra 2", radicals),
    "complex": ("Complex numbers", "Algebra 2", complex_numbers),
    "logarithms": ("Logarithms and exponentials", "Precalculus", logarithms),
    "functions": ("Functions", "Precalculus", functions),
    "trigonometry": ("Trigonometric values", "Trigonometry", trigonometry),
    "derivatives": ("Derivatives", "Calculus", derivatives),
    "integrals": ("Definite integrals", "Calculus", integrals),
    "statistics": ("Mean and probability", "Statistics", statistics),
}


def topics():
    return [{"id": k, "label": v[0], "course": v[1]} for k, v in TOPICS.items()]


def generate(topic, difficulty=1, seed=0, choices=False):
    if topic not in TOPICS:
        raise Unsupported("Unknown topic.")
    d = max(1, min(3, int(difficulty)))
    for attempt in range(8):  # a random draw can be degenerate, so check and redraw
        r = random.Random(f"{topic}:{d}:{seed}:{attempt}")
        problem = TOPICS[topic][2](r, d)
        problem = {k: v for k, v in problem.items() if v is not None}
        if grade(problem, problem["answer"])["status"] == "verified":
            break
    else:
        raise Unsupported("I couldn't build a checked problem. Try another seed.")
    problem |= {"id": f"{topic}-{d}-{seed}", "topic": topic, "difficulty": d, "seed": seed}
    if choices and problem["kind"] == "expr" and problem.get("form") != "factored":
        problem["choices"] = _choices(problem, r)
    return problem


def _choices(problem, r):
    right = to_sympy(parse_line(problem["answer"])["parts"][0][0])
    wrong = [-right, right + 1, right - 1, 2 * right, right + x if right.free_symbols else right + 2]
    options, picked = [problem["answer"]], [right]
    r.shuffle(wrong)
    for w in wrong:
        if len(options) < 4 and not any(is_zero(w - p) for p in picked):
            options.append(L(w))
            picked.append(w)
    r.shuffle(options)
    return options


def _is_factored(tree, expected):
    """True when the student's product has every factor of the full factorisation."""
    def count(node):
        if node[0] in ("mul",):
            return count(node[1]) + count(node[2])
        if node[0] == "neg":
            return count(node[1])
        if node[0] == "pow" and node[2][0] == "num":
            return count(node[1]) * int(sp.Rational(node[2][1]))
        return 1 if to_sympy(node).free_symbols else 0
    content, factors = sp.factor_list(expected)
    if count(tree) < sum(n for _, n in factors):
        return False
    # A number left inside a bracket, as in (2x + 4)(x + 1), is not fully factored.
    def inner(node):
        if node[0] in ("mul", "neg"):
            return all(inner(c) for c in node[1:])
        if node[0] == "pow":
            return inner(node[1])
        value = to_sympy(node)
        return not value.free_symbols or abs(sp.factor_list(value)[0]) == 1
    return inner(tree)


def grade(problem, answer):
    """Compare a student's final answer with the problem."""
    try:
        if problem["kind"] in ("solve", "system") and "\\in" in answer:
            same = answer.replace(" ", "") == problem["answer"].replace(" ", "")
            return _result("verified" if same else "unsupported", "" if same else "Write the answer with inequality signs.")
        line = parse_line(answer)
        if problem["kind"] == "expr":
            if line["kind"] == "none" or len(line["parts"]) != 1:
                return _result("incorrect", "I expected a single expression.", "other")
            tree = line["parts"][0][-1]
            expected = to_sympy(parse_line(problem["answer"])["parts"][0][0])
            zero = is_zero(to_sympy(tree) - expected)
            if zero is None:
                return _result("unable", "I couldn't compare that with the answer.")
            if not zero:
                return _result("incorrect", "That is not equal to the answer.", "other")
            if problem.get("form") == "factored" and not _is_factored(tree, expected):
                return _result("ambiguous", "That is equal, but it isn't fully factored yet.")
            if problem.get("form") == "expanded" and any(n[0] in ("mul", "pow") and _has_sum(n) for n in _walk(tree)):
                return _result("ambiguous", "That is equal, but it isn't fully expanded yet.")
            return _result("verified")
        if problem["kind"] == "system":
            values = {p[0][1]: to_sympy(p[2]) for p in line["parts"] if len(p) == 3 and p[0][0] == "sym"}
            if len(line["parts"]) == 1 and line["kind"] == "expr":
                return _result("unsupported", "Write both values, like x = 2, y = 3.")
            goal = parse_line(", ".join(problem["lines"]))["parts"]
            if set(values) != {"x", "y"}:
                return _result("ambiguous", "Give a value for both x and y.")
            subs = {sp.Symbol(k): v for k, v in values.items()}
            good = all(is_zero((to_sympy(g[0]) - to_sympy(g[2])).subs(subs)) for g in goal)
            return _result("verified") if good else _result("incorrect", "Those values do not satisfy both equations.", "other")
        if line["kind"] == "expr" and line["parts"]:  # a bare "4, -3" lists values of x
            line = {**line, "kind": "relation", "parts": [[("sym", "x"), "=", p[0]] for p in line["parts"]]}
        expected = line_solutions(parse_line(problem["latex"]), x, {})
        verdict = compare_sets(expected, line_solutions(line, x, {}))
        if verdict == "same":
            return _result("verified")
        if verdict == "lost":
            return _result("incorrect", MISTAKES["lost"] + " There is at least one more.", "lost")
        if verdict == "extra":
            return _result("incorrect", "At least one of these does not satisfy the original.", "extraneous")
        return _result("unable", "I couldn't compare that with the answer.") if verdict is None else _result("incorrect", "That does not satisfy the original.", "other")
    except Unsupported as exc:
        return _result("unsupported", str(exc))


def _walk(node):
    if isinstance(node, tuple):
        yield node
        for child in node[1:]:
            yield from _walk(child)


def _has_sum(node):
    return any(n[0] in ("add",) for c in node[1:] if isinstance(c, tuple) for n in _walk(c))
