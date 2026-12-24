"""Checks a student's written steps without trusting any language model.

Each line is compared with the work before it. The verdicts are:
verified, incorrect, ambiguous, unsupported, unable.
"""

import random

import sympy as sp

from .parse import Unsupported, parse_line, to_sympy

_REL = {"=": sp.Eq, "<": sp.Lt, ">": sp.Gt, "<=": sp.Le, ">=": sp.Ge, "!=": sp.Ne}


# ---------- equality ----------

def _numeric(expr, symbols, seed=11, tries=6):
    """Largest |expr| seen at random points, or None when it can't be evaluated."""
    rng, seen = random.Random(seed), []
    for k in range(tries * 3):
        # Positive points first: radicals and logs are defined there.
        point = {s: sp.Rational(rng.randint(3, 60) * (1 if k % 3 else -1), 17) for s in symbols}
        try:
            value = complex(sp.N(expr.subs(point), 30))
        except (TypeError, ValueError, ZeroDivisionError, OverflowError):
            continue
        if value == value and abs(value) != float("inf"):
            seen.append(abs(value))
        if len(seen) >= tries:
            break
    return seen or None


def is_zero(expr):
    """True, False, or None when neither can be established."""
    expr = sp.sympify(expr)
    if expr == 0:
        return True
    if expr.has(sp.zoo, sp.nan, sp.oo):
        return None
    symbols = sorted(expr.free_symbols, key=str)
    seen = _numeric(expr, symbols, tries=6 if symbols else 1)
    if seen and max(seen) > 1e-9:
        # Radicals and logs may differ only off the positive branch.
        positive = {s: sp.Symbol(s.name, positive=True) for s in symbols}
        if expr.has(sp.log, sp.Abs) or any(p.exp.is_Rational and not p.exp.is_Integer for p in expr.atoms(sp.Pow)):
            if sp.simplify(expr.subs(positive)) == 0:
                return None
        return False
    for attempt in (sp.expand, sp.simplify):
        if attempt(expr) == 0:
            return True
    return True if seen and len(seen) >= 5 else None


# ---------- solution sets ----------

def solve_relation(row, var, defs):
    """Solution set of one relation (possibly chained) over the complex numbers for
    equations and over the reals for inequalities."""
    result = None
    for a, op, b in zip(row[::2], row[1::2], row[2::2]):
        left, right = to_sympy(a, defs), to_sympy(b, defs)
        if op == "~":
            raise Unsupported("I don't check approximate values as steps.")
        if op == "=":
            part = solve_equation(left, right, var)
        else:
            if (left - right).has(sp.I):
                raise Unsupported("Inequalities need real numbers.")
            real = sp.Symbol("x_", real=True)
            rel = _REL[op](left.subs(var, real), right.subs(var, real))
            if rel in (sp.true, sp.false):
                part = sp.S.Reals if rel == sp.true else sp.S.EmptySet
            else:
                part = sp.solveset(rel, real, sp.S.Reals)
            if part.has(sp.ConditionSet) or part.has(sp.Intersection):
                raise Unsupported("I can't solve that inequality.")
        result = part if result is None else sp.Intersection(result, part)
    return result


def solve_equation(left, right, var):
    diff = sp.together(left - right)
    if is_zero(diff):
        return sp.S.Complexes
    if not diff.has(var):
        return sp.S.EmptySet
    try:
        if diff.has(sp.Abs, sp.sin, sp.cos, sp.tan, sp.sec, sp.csc, sp.cot):
            result = sp.solveset(sp.Eq(left, right), var, sp.S.Reals)
            if result.has(sp.ConditionSet):
                raise Unsupported("I can't solve that equation.")
            return result
        found = sp.solve(sp.Eq(left, right), var)
    except (NotImplementedError, AttributeError) as exc:
        raise Unsupported("I can't solve that equation.") from exc
    good = []
    for value in found:
        check = (left - right).subs(var, value)
        # Skips roots that fail in the original, including zero denominators.
        if check.is_number and (check.has(sp.zoo, sp.nan) or abs(sp.N(check, 30)) > 1e-9):
            continue
        good.append(sp.radsimp(sp.simplify(value)))
    return sp.FiniteSet(*good)


def line_solutions(line, var, defs):
    if line["kind"] == "none":
        return sp.S.EmptySet
    sets = [solve_relation(row, var, defs) for row in line["parts"]]
    return (sp.Intersection if line["join"] == "and" else sp.Union)(*sets)


def _numbers(values):
    return [complex(sp.N(v, 25)) for v in values]


def compare_sets(old, new):
    """'same', 'lost', 'extra', 'different', or None when undecidable."""
    if old == new:
        return "same"
    if isinstance(old, sp.FiniteSet) and isinstance(new, sp.FiniteSet):
        try:
            a, b = _numbers(old), _numbers(new)
        except TypeError:  # literal equations: compare symbolically
            a_only = [v for v in old if not any(is_zero(v - w) for w in new)]
            b_only = [v for v in new if not any(is_zero(v - w) for w in old)]
        else:
            close = lambda p, q: abs(p - q) < 1e-9 * max(1, abs(p))
            a_only = [p for p in a if not any(close(p, q) for q in b)]
            b_only = [q for q in b if not any(close(p, q) for p in a)]
        return {(0, 0): "same", (1, 0): "lost", (0, 1): "extra"}.get((bool(a_only), bool(b_only)), "different")
    try:
        if old.is_subset(new) and new.is_subset(old):
            return "same"
        if new.is_subset(old):
            return "lost"
        if old.is_subset(new):
            return "extra"
        if sp.SymmetricDifference(old, new) == sp.S.EmptySet:
            return "same"
    except (TypeError, NotImplementedError, RecursionError):
        return None
    return "different" if old.is_subset(new) is False else None


# ---------- naming the mistake ----------

def _terms(node, sign=1):
    if node[0] == "add":
        return _terms(node[1], sign) + _terms(node[2], sign)
    if node[0] == "neg":
        return _terms(node[1], -sign)
    return [(sign, node)]


def _join(terms):
    out = None
    for sign, node in terms:
        node = node if sign > 0 else ("neg", node)
        out = node if out is None else ("add", out, node)
    return out or ("num", "0")


def _variants(node):
    """Trees a student gets from one classic slip, each with the slip's name."""
    kind = node[0]
    if kind == "mul":
        for a, b in ((node[1], node[2]), (node[2], node[1])):
            terms = _terms(b)
            if len(terms) > 1:
                yield "distribution", _join([(terms[0][0], ("mul", a, terms[0][1]))] + terms[1:])
                if a[0] == "neg" or (a[0] == "num"):
                    first, rest = terms[0], terms[1:]
                    yield "sign", _join([(first[0], ("mul", a, first[1]))] + [(-s, ("mul", a, t)) for s, t in rest])
    if kind == "neg":
        terms = _terms(node[1])
        if len(terms) > 1:
            yield "sign", _join([(-terms[0][0], terms[0][1])] + terms[1:])
    if kind == "pow" and node[2][0] == "num":
        terms = _terms(node[1])
        if len(terms) > 1:
            yield "power", _join([(1, ("pow", t if s > 0 else ("neg", t), node[2])) for s, t in terms])
            yield "power", _join([(s, ("pow", t, node[2])) for s, t in terms])
    if kind == "div":
        top, bottom = _terms(node[1]), _terms(node[2])
        if len(top) > 1:
            for k in range(len(top)):
                rest = top[:k] + top[k + 1:]
                yield "cancel", _join(rest)  # cancelled one term against the denominator
                yield "cancel", _join(rest + [(top[k][0], ("div", top[k][1], node[2]))])
        if len(bottom) > 1:
            yield "cancel", _join([(1, ("div", node[1], ("num", "1")))])
    if kind == "fn" and node[1] == "sqrt" and len(_terms(node[2])) > 1:
        yield "radical", _join([(s, ("fn", "sqrt", t, node[3])) for s, t in _terms(node[2])])
    for i, child in enumerate(node[1:], 1):
        if isinstance(child, tuple):
            for name, new in _variants(child):
                yield name, node[:i] + (new,) + node[i + 1:]


MISTAKES = {
    "sign": "A sign changed here. Check whether each term should be positive or negative.",
    "distribution": "The number outside the parentheses has to multiply every term inside.",
    "power": "A power of a sum is not the sum of the powers: (a + b)² = a² + 2ab + b².",
    "cancel": "Only factors of the whole top and bottom can be canceled, not single terms.",
    "radical": "A root of a sum is not the sum of the roots.",
    "arithmetic": "The structure is right but a number is off. Recheck the arithmetic.",
    "factoring": "Multiplying these factors back out does not give the previous line.",
    "one_side": "The same operation has to be done to both sides.",
    "lost": "A solution was lost in this step.",
    "inequality": "Multiplying or dividing by a negative number flips the inequality sign.",
    "other": "This line does not follow from the one before it.",
}


def _diagnose(old_row, new_row, defs):
    """Best explanation for why new_row does not follow from old_row."""
    try:
        if len(old_row) == 1 and len(new_row) == 1:
            new = to_sympy(new_row[0], defs)
            for name, tree in _variants(old_row[0]):
                if is_zero(to_sympy(tree, defs) - new):
                    return name
            terms = _terms(old_row[0])
            for k, (s, t) in enumerate(terms):
                if is_zero(to_sympy(_join(terms[:k] + [(-s, t)] + terms[k + 1:]), defs) - new):
                    return "sign"
            if new_row[0][0] in ("mul", "pow") and new.is_polynomial():
                return "factoring"
            old = to_sympy(old_row[0], defs)
            if old.is_number or (sp.expand(old - new)).is_number:
                return "arithmetic"
            return "other"
        if len(old_row) == 3 and len(new_row) == 3:
            if old_row[1] != "=":
                flip = {"<": ">", ">": "<", "<=": ">=", ">=": "<="}
                var = _single_variable([old_row, new_row], defs)
                flipped = [new_row[0], flip.get(new_row[1], new_row[1]), new_row[2]]
                if var is not None and compare_sets(solve_relation(old_row, var, defs), solve_relation(flipped, var, defs)) == "same":
                    return "inequality"
                return "other"
            same = lambda row: _equivalent_equations(row, new_row, defs)
            for side in (0, 2):
                for name, tree in _variants(old_row[side]):
                    if same([tree, "=", old_row[2]] if side == 0 else [old_row[0], "=", tree]):
                        return name
            # A term moved across, or dropped, without changing its sign.
            for side, other in ((0, 2), (2, 0)):
                terms = _terms(old_row[side])
                for k, (s, t) in enumerate(terms):
                    rest = _join(terms[:k] + terms[k + 1:])
                    moved = ("add", old_row[other], t if s > 0 else ("neg", t))
                    if same([rest, "=", moved]):
                        return "sign"
                    if same([rest, "=", old_row[other]]):
                        return "one_side"
            left_ok = is_zero(to_sympy(old_row[0], defs) - to_sympy(new_row[0], defs))
            if new_row[0][0] in ("mul", "pow") and is_zero(to_sympy(old_row[2], defs) - to_sympy(new_row[2], defs)):
                return "factoring"
            if left_ok or to_sympy(new_row[0], defs).is_Symbol:
                return "arithmetic"
    except (Unsupported, TypeError, ValueError, NotImplementedError, ZeroDivisionError, RecursionError):
        pass
    return "other"


# ---------- comparing two lines ----------

def _symbols(rows, defs):
    found = set()
    for row in rows:
        for tree in row[::2]:
            found |= to_sympy(tree, defs).free_symbols
    return found


def _single_variable(rows, defs):
    symbols = _symbols(rows, defs)
    return symbols.pop() if len(symbols) == 1 else None


def _equivalent_equations(old, new, defs):
    """True when two equations have the same solutions."""
    var = _single_variable([old, new], defs)
    if var is not None:
        return compare_sets(solve_relation(old, var, defs), solve_relation(new, var, defs)) == "same"
    a = to_sympy(old[0], defs) - to_sympy(old[2], defs)
    b = to_sympy(new[0], defs) - to_sympy(new[2], defs)
    if is_zero(a) or is_zero(b):
        return bool(is_zero(a) and is_zero(b))
    shared = sorted(a.free_symbols & b.free_symbols, key=str)
    if a.free_symbols != b.free_symbols or not shared:
        return False
    ratio = sp.cancel(sp.together(a / b))
    if ratio.is_number and ratio != 0:
        return True
    for var in shared:
        try:
            return compare_sets(sp.FiniteSet(*sp.solve(a, var)), sp.FiniteSet(*sp.solve(b, var))) == "same"
        except NotImplementedError:
            continue
    return None


def _domain_note(old, new):
    """Values allowed after simplifying but not before it."""
    def poles(expr):
        bottom = sp.denom(sp.together(expr))
        symbols = bottom.free_symbols
        if len(symbols) != 1:
            return None, set()
        var = next(iter(symbols))
        return var, {v for v in sp.solve(bottom, var) if v.is_real}
    try:
        var, before = poles(old)
        lost = before - poles(new)[1]
    except (NotImplementedError, TypeError):
        return ""
    if not lost:
        return ""
    return "True as long as " + " and ".join(f"${var} \\ne {sp.latex(v)}$" for v in sorted(lost, key=sp.default_sort_key)) + "."


def _result(status, note="", mistake=None):
    out = {"status": status, "note": note}
    if mistake:
        out["mistake"] = mistake
    return out


def _compare(old, new, defs):
    if old["kind"] == "expr" and new["kind"] == "expr":
        if len(old["parts"]) != 1 or len(new["parts"]) != 1:
            return _result("unsupported", "I check one expression per line.")
        a, b = to_sympy(old["parts"][0][0], defs), to_sympy(new["parts"][0][0], defs)
        zero = is_zero(a - b)
        if zero:
            return _result("verified", _domain_note(a, b))
        if zero is None:
            return _result("ambiguous", "These match for positive values, but not everywhere.")
        name = _diagnose(old["parts"][0], new["parts"][0], defs)
        return _result("incorrect", MISTAKES[name], name)

    if old["kind"] == "expr":
        return _result("ambiguous", "The last line was an expression and this one is an equation, so I can't tell how they connect.")
    if new["kind"] == "expr":
        return _result("ambiguous", "The last line was an equation and this one is only an expression.")

    rows = old["parts"] + new["parts"]
    symbols = _symbols(rows, defs)
    if len(symbols) > 1:
        if len(old["parts"]) == len(new["parts"]) == 1 and len(old["parts"][0]) == len(new["parts"][0]) == 3 \
                and old["parts"][0][1] == new["parts"][0][1] == "=":
            same = _equivalent_equations(old["parts"][0], new["parts"][0], defs)
            if same:
                return _result("verified")
            if same is None:
                return _result("unable", "I couldn't compare these equations.")
            name = _diagnose(old["parts"][0], new["parts"][0], defs)
            return _result("incorrect", MISTAKES[name], name)
        return _result("unsupported", "I can't check this many unknowns in one line.")
    if not symbols:
        return _truth(new, defs)
    var = symbols.pop()
    before, after = line_solutions(old, var, defs), line_solutions(new, var, defs)
    verdict = compare_sets(before, after)
    if verdict == "same":
        return _result("verified")
    if verdict is None:
        return _result("unable", "I couldn't compare the solutions of these lines.")
    if new.get("real_only") and isinstance(before, sp.FiniteSet) and all(not v.is_real for v in before):
        return _result("verified", "There are no real solutions, but there are complex ones.")
    latex = lambda s: "$" + ", ".join(f"{var} = {sp.latex(v)}" for v in sorted(s, key=sp.default_sort_key)) + "$"
    if verdict == "lost" and isinstance(before, sp.FiniteSet):
        if after != sp.S.EmptySet:
            real = [v for v in before if v.is_real]
            if compare_sets(sp.FiniteSet(*real), after) == "same":
                return _result("verified", f"These are the real solutions. Over the complex numbers there is also {latex(before - after)}.")
            return _result("incorrect", MISTAKES["lost"], "lost") | {"lost": latex(sp.FiniteSet(*before) - after)}
    if verdict == "extra" and isinstance(after, sp.FiniteSet) and before != sp.S.EmptySet or \
            verdict == "extra" and _is_squaring(old, new, defs):
        extra = [v for v in after if not any(is_zero(v - w) for w in before)] if isinstance(after, sp.FiniteSet) else []
        listing = _is_answer(new)
        note = f"{latex(extra)} does not satisfy the earlier equation, so it is an extraneous solution." if extra else ""
        if listing:
            return _result("incorrect", note, "extraneous")
        return _result("ambiguous", "This step can add solutions. " + note + " Check your answers in the original equation.")
    if verdict == "extra" and before == sp.S.EmptySet and _is_answer(new):
        return _result("incorrect", "Substituting this back into the original equation does not work, so it is an extraneous solution.", "extraneous")
    if len(old["parts"]) == len(new["parts"]) == 1:
        name = _diagnose(old["parts"][0], new["parts"][0], defs)
    else:
        name = "other"
    return _result("incorrect", MISTAKES[name], name)


def _is_answer(line):
    return all(len(p) == 3 and p[1] == "=" and p[0][0] == "sym" for p in line["parts"])


def _is_squaring(old, new, defs):
    if len(old["parts"]) != 1 or len(new["parts"]) != 1 or len(old["parts"][0]) != 3 or len(new["parts"][0]) != 3:
        return False
    a, b, c, d = (to_sympy(t, defs) for t in (old["parts"][0][0], old["parts"][0][2], new["parts"][0][0], new["parts"][0][2]))
    return bool(is_zero(a ** 2 - c) and is_zero(b ** 2 - d))


def _truth(line, defs):
    """A line with no unknowns is simply true or false."""
    for row in line["parts"]:
        for a, op, b in zip(row[::2], row[1::2], row[2::2]):
            left, right = to_sympy(a, defs), to_sympy(b, defs)
            if op == "~":
                close = abs(complex(sp.N(left - right))) <= 0.006 * max(1, abs(complex(sp.N(left))))
                if not close:
                    return _result("incorrect", MISTAKES["arithmetic"], "arithmetic")
            elif op == "=":
                if not is_zero(left - right):
                    name = _diagnose([a], [b], defs)
                    return _result("incorrect", MISTAKES[name], name)
            elif not bool(_REL[op](left, right)):
                return _result("incorrect", "This comparison is not true.", "arithmetic")
    return _result("verified")


def _identity(row, defs):
    """A chain such as 2(x+3) = 2x + 6 that starts from an expression."""
    for a, b in zip(row[:-2:2], row[2::2]):
        zero = is_zero(to_sympy(a, defs) - to_sympy(b, defs))
        if zero is None:
            return _result("unable", "I couldn't settle whether both sides are equal.")
        if not zero:
            name = _diagnose([a], [b], defs)
            return _result("incorrect", MISTAKES[name], name)
    return _result("verified")


# ---------- whole pieces of work ----------

def _definition(line):
    """('f', 'x', tree) for a line such as f(x) = x^2 + 1."""
    if line["kind"] == "relation" and len(line["parts"]) == 1 and len(line["parts"][0]) >= 3:
        head = line["parts"][0][0]
        if head[0] == "call" and head[2][0] == "sym" and line["parts"][0][1] == "=":
            return head[1], head[2][1], line["parts"][0][-1]
    return None


def _system(lines, defs):
    """The leading equations when a problem starts with two or more in several unknowns."""
    rows = []
    for line in lines:
        if line is None or line["kind"] != "relation" or any(len(p) != 3 or p[1] != "=" for p in line["parts"]):
            break
        if len(line["parts"]) > 1 and line["join"] != "and" and not rows and len(_symbols(line["parts"], defs)) < 2:
            break
        new = rows + line["parts"]
        symbols = _symbols(new, defs)
        rows = new
        if len(rows) >= 2 and len(rows) >= len(symbols) >= 2:
            unknowns = sorted(symbols, key=str)
            equations = [to_sympy(r[0], defs) - to_sympy(r[2], defs) for r in rows]
            solutions = sp.solve(equations, unknowns, dict=True)
            if len(solutions) == 1 and len(solutions[0]) < len(unknowns):
                return None  # the second line only rewrites the first
            return {"count": lines.index(line) + 1, "unknowns": unknowns, "solutions": solutions}
        if len(symbols) < 2:
            break
    return None


def _check_in_system(line, system, defs):
    if line["kind"] == "none":
        return _result("verified") if not system["solutions"] else _result("incorrect", "This system does have a solution.", "other")
    if line["kind"] != "relation":
        return _result("ambiguous", "I can't tell how this expression fits the system.")
    if not system["solutions"]:
        return _result("ambiguous", "This system has no solution, so I can't check the steps against one.")
    for row in line["parts"]:
        if len(row) != 3 or row[1] != "=":
            return _result("unsupported", "I only check equations inside a system.")
        diff = to_sympy(row[0], defs) - to_sympy(row[2], defs)
        holds = [is_zero(diff.subs(s)) for s in system["solutions"]]
        if not any(holds):
            return _result("incorrect", "This does not hold for the solution of the system.", "other")
        if not all(holds) and row[0][0] != "sym":
            return _result("incorrect", MISTAKES["other"], "other")
    return _result("verified")


def check_steps(texts):
    lines, errors = [], []
    names = set()
    for text in texts:
        try:
            line = parse_line(text, names)
            definition = _definition(line)
            if definition:
                names.add(definition[0])
            lines.append(line)
            errors.append("")
        except Unsupported as exc:
            lines.append(None)
            errors.append(str(exc))
        except RecursionError:
            lines.append(None)
            errors.append("That expression is nested too deeply.")
    defs, steps, previous, root, widened = {}, [], None, None, False
    system = None
    try:
        system = _system(lines, defs)
    except (Unsupported, NotImplementedError, TypeError, ValueError):
        pass
    for index, (text, line) in enumerate(zip(texts, lines)):
        if line is None:
            steps.append(_result("unsupported", errors[index]))
            continue
        try:
            step = _check_line(index, line, previous, system, defs)
        except Unsupported as exc:
            step = _result("unsupported", str(exc))
        except (NotImplementedError, TypeError, ValueError, ZeroDivisionError, RecursionError, AttributeError):
            step = _result("unable", "I couldn't work this line out.")
        if step["status"] == "given":
            root, widened = line, False
        widened |= step["status"] == "ambiguous"
        if widened and root and step["status"] == "verified" and _is_answer(line):
            step = _compare(root, line, defs)  # answers must satisfy the original, not only the squared line
        steps.append(step)
        definition = _definition(line)
        if definition:
            defs[definition[0]] = (definition[1], definition[2])
            continue
        if step["status"] in ("verified", "given", "ambiguous") or previous is None:
            previous = _carry(line)
        elif step["status"] == "incorrect":
            previous = _carry(line)  # judge later lines on their own step, not on the earlier slip
    for i, step in enumerate(steps):
        step["index"] = i
    first = next((s["index"] for s in steps if s["status"] == "incorrect"), None)
    statuses = [s["status"] for s in steps]
    checked = "verified" in statuses
    overall = "incorrect" if first is not None else "unsupported" if statuses and all(s == "unsupported" for s in statuses) \
        else next((s for s in ("unable", "ambiguous", "unsupported") if s in statuses), "verified" if checked else "given")
    return {"overall": overall, "first_error": first, "steps": steps}


def _carry(line):
    """What the next line should be compared with."""
    if line["kind"] == "relation" and len(line["parts"]) == 1 and line.get("chain"):
        return {**line, "kind": "expr", "parts": [[line["parts"][0][-1]]]}
    return line


def _check_line(index, line, previous, system, defs):
    definition = _definition(line)
    if definition:
        if definition[0] in defs:
            old = {"kind": "expr", "parts": [[defs[definition[0]][1]]]}
            return _compare(old, {"kind": "expr", "parts": [[definition[2]]]}, defs)
        return _result("given")
    if system and index < system["count"]:
        return _result("given")
    if system:
        return _check_in_system(line, system, defs)
    symbols = _symbols(line["parts"], defs) if line["parts"] else set()
    single = line["parts"][0] if len(line["parts"]) == 1 else None
    if line["kind"] == "relation" and line["continued"] and previous and previous["kind"] == "expr":
        line["chain"] = True
        return _identity([previous["parts"][0][0], "="] + single, defs)
    if line["kind"] == "relation" and not symbols:
        line["chain"] = True
        truth = _truth(line, defs)
        if previous and previous["kind"] == "expr" and truth["status"] == "verified" and single:
            return _compare(previous, {"kind": "expr", "parts": [[single[0]]]}, defs)
        return truth
    if previous is None or (previous["kind"] == "expr" and line["kind"] == "relation"):
        # An identity such as (x+1)^2 = x^2+2x+1 is work to check; an equation is given.
        if single and set(single[1::2]) == {"="} and (len(single) > 3 or single[0][0] in ("mul", "pow", "diff", "int", "lim", "div")):
            identity = _identity(single, defs)
            if identity["status"] == "verified" or len(single) > 3 or single[0][0] in ("diff", "int", "lim"):
                line["chain"] = True
                return _constant_of_integration(single, defs) or identity
            if previous is None and identity.get("mistake") in ("power", "distribution", "cancel", "radical"):
                return _result("ambiguous", "If this is an equation to solve, carry on. If the right side is meant to be the left side rewritten: " + identity["note"])
        if previous is None:
            return _result("given")
    return _compare(previous, line, defs)


def _constant_of_integration(row, defs):
    if row[0][0] != "int" or row[0][3] is not None or len(row) != 3:
        return None
    var = sp.Symbol(row[0][2])
    if not is_zero(sp.diff(to_sympy(row[2], defs), var) - to_sympy(row[0][1], defs)):
        return _result("incorrect", "Differentiating this does not give back the integrand.", "other")
    has_constant = sp.Symbol("C") in to_sympy(row[2], defs).free_symbols or sp.Symbol("c") in to_sympy(row[2], defs).free_symbols
    return _result("verified", "" if has_constant else "Remember the constant of integration, + C.")
