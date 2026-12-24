"""Restricted parser for school mathematics, written as LaTeX or plain text.

Text becomes a small tuple tree, and only `to_sympy` turns that tree into SymPy
objects. Nothing is ever passed to eval/sympify, so handwriting or model output
cannot run code. Anything outside the grammar raises Unsupported.

Tree nodes: ('num', str) ('sym', name) ('add', a, b) ('neg', a) ('mul', a, b)
('div', a, b) ('pow', a, b) ('fn', name, arg, extra) ('call', name, arg)
('diff', body, var) ('int', body, var, lo, hi) ('lim', body, var, to) ('pm', a, b)
"""

import re

import sympy as sp

MAX_LEN = 600
MAX_POWER = 200


class Unsupported(ValueError):
    """The text is outside what the verifier understands."""


_FUNCS = {
    "sin": sp.sin, "cos": sp.cos, "tan": sp.tan, "sec": sp.sec, "csc": sp.csc, "cot": sp.cot,
    "arcsin": sp.asin, "arccos": sp.acos, "arctan": sp.atan, "asin": sp.asin, "acos": sp.acos,
    "atan": sp.atan, "sinh": sp.sinh, "cosh": sp.cosh, "tanh": sp.tanh,
    "ln": sp.log, "exp": sp.exp, "log": None, "sqrt": None, "abs": sp.Abs,
}
_GREEK = {"alpha", "beta", "gamma", "delta", "epsilon", "theta", "lambda", "mu", "phi",
          "rho", "sigma", "tau", "omega", "varphi", "varepsilon"}
_REL = {"=": "=", "<": "<", ">": ">", "\\le": "<=", "\\leq": "<=", "\\ge": ">=", "\\geq": ">=",
        "\\ne": "!=", "\\neq": "!=", "\\lt": "<", "\\gt": ">", "\\approx": "~"}
_UNICODE = {
    "−": "-", "–": "-", "×": r"\times ", "·": r"\cdot ", "⋅": r"\cdot ", "÷": r"\div ", "≤": r"\le ",
    "≥": r"\ge ", "≠": r"\ne ", "π": r"\pi ", "θ": r"\theta ", "√": r"\sqrt ", "±": r"\pm ",
    "∞": r"\infty ", "²": "^2", "³": "^3", "°": r"^\circ ", "½": r"\frac{1}{2}", "→": r"\to ",
    "≈": r"\approx ", "∫": r"\int ",
}
_TOKEN = re.compile(r"\\[a-zA-Z]+|\\.|\d+(?:\.\d+)?|\.\d+|[a-zA-Z]|<=|>=|!=|\*\*|[-+*/^_=<>(){}\[\]|,;!%']")
_WORD = re.compile(r"(?<![\\a-zA-Z])(arcsin|arccos|arctan|asin|acos|atan|sinh|cosh|tanh|sin|cos|tan|sec|csc|cot"
                   r"|log|ln|exp|sqrt|abs|pi|theta|infinity)(?=[a-zA-Z]?(?![a-zA-Z]))")


def clean(text):
    """Remove presentation-only LaTeX so that equivalent spellings tokenize alike."""
    if len(text) > MAX_LEN:
        raise Unsupported("That line is too long to check.")
    for a, b in _UNICODE.items():
        text = text.replace(a, b)
    text = text.replace("$", " ").replace("&", " ").replace(r"\\", " ")
    text = re.sub(r"\\(?:left|right|big|Big|bigl|bigr|displaystyle|textstyle|limits|quad|qquad|[,;:! ])(?![a-zA-Z])", " ", text)
    text = re.sub(r"\\(?:dfrac|tfrac|cfrac)", r"\\frac", text)
    text = re.sub(r"\\(?:mathrm|operatorname|mathit|mathbf|text)\s*\{([^{}]*)\}", r" \1 ", text)
    text = text.replace(r"\lbrace", r"\{").replace(r"\rbrace", r"\}").replace(r"\vert", "|").replace(r"\degree", r"^\circ")
    text = re.sub(r"\^\{\s*\\circ\s*\}", r"^\\circ", text)
    text = _WORD.sub(lambda m: "\\" + {"infinity": "infty"}.get(m.group(1), m.group(1)) + " ", text)
    return text


def tokenize(text):
    text = clean(text)
    out, pos = [], 0
    while pos < len(text):
        if text[pos].isspace():
            pos += 1
            continue
        m = _TOKEN.match(text, pos)
        if not m:
            raise Unsupported(f"I can't read the symbol “{text[pos]}”.")
        tok = m.group()
        out.append({"**": "^", "<=": "\\le", ">=": "\\ge", "!=": "\\ne"}.get(tok, tok))
        pos = m.end()
    return out


class _Parser:
    def __init__(self, tokens, functions=()):
        self.t, self.i, self.functions, self.depth = tokens, 0, set(functions), 0

    def peek(self, k=0):
        return self.t[self.i + k] if self.i + k < len(self.t) else None

    def next(self):
        tok = self.peek()
        if tok is None:
            raise Unsupported("The expression looks unfinished.")
        self.i += 1
        return tok

    def expect(self, tok):
        if self.peek() != tok:
            raise Unsupported(f"I expected “{tok}” " + (f"before “{self.peek()}”." if self.peek() else "at the end."))
        self.i += 1

    # expression := term (('+'|'-'|'\pm') term)*
    def expr(self):
        self.depth += 1
        if self.depth > 40:
            raise Unsupported("That expression is nested too deeply.")
        tok = self.peek()
        if tok in ("+", "-", "\\pm"):
            self.i += 1
            first = self.term()
            node = {"+": first, "-": ("neg", first), "\\pm": ("pm", ("num", "0"), first)}[tok]
        else:
            node = self.term()
        while self.peek() in ("+", "-", "\\pm", "\\mp"):
            op = self.next()
            right = self.term()
            node = ("add", node, right) if op == "+" else ("add", node, ("neg", right)) if op == "-" else ("pm", node, right)
        self.depth -= 1
        return node

    def term(self):
        node = self.factor()
        while True:
            tok = self.peek()
            if tok in ("*", "\\cdot", "\\times"):
                self.i += 1
                node = ("mul", node, self.signed())
            elif tok in ("/", "\\div"):
                self.i += 1
                node = ("div", node, self.signed())
            elif self.starts_factor(tok):
                node = ("mul", node, self.factor())
            else:
                return node

    def signed(self):
        if self.peek() == "-":
            self.i += 1
            return ("neg", self.factor())
        return self.factor()

    def starts_factor(self, tok):
        if tok is None:
            return False
        if tok == "|":
            return self.bar_depth == 0
        return (tok[0].isalnum() or tok[0] == "." or tok in ("(", "[", "{", "\\{")
                or (tok[0] == "\\" and tok[1:] in _KNOWN))

    bar_depth = 0

    def factor(self):
        node = self.atom()
        while True:
            tok = self.peek()
            if tok == "^":
                self.i += 1
                if self.peek() == "\\circ":
                    self.i += 1
                    node = ("mul", node, ("div", ("sym", "pi"), ("num", "180")))
                    continue
                node = ("pow", node, self.group())
            elif tok == "!":
                self.i += 1
                node = ("fn", "factorial", node, None)
            elif tok == "%":
                self.i += 1
                node = ("div", node, ("num", "100"))
            else:
                return node

    def group(self):
        """An argument after ^, _ or \\frac: {...} or a single token."""
        if self.peek() == "{":
            self.i += 1
            node = self.expr()
            self.expect("}")
            return node
        if self.peek() == "-":
            self.i += 1
            return ("neg", self.group())
        tok = self.peek()
        if tok and tok[0].isdigit() and len(tok) > 1 and "." not in tok and self.peek(-1) != "^":
            self.t[self.i:self.i + 1] = list(tok)  # \frac12 means 1/2
        return self.atom()

    def bracketed(self, close):
        saved, self.bar_depth = self.bar_depth, 0
        node = self.expr()
        self.bar_depth = saved
        self.expect(close)
        return node

    def subscript(self):
        if self.peek() != "_":
            return ""
        self.i += 1
        if self.peek() == "{":
            self.i += 1
            parts = []
            while self.peek() != "}":
                parts.append(self.next())
            self.i += 1
        else:
            parts = [self.next()]
        name = "".join(parts).strip("\\")
        if not re.fullmatch(r"[0-9a-zA-Z+\-]{1,12}", name):
            raise Unsupported("I can't read that subscript.")
        return "_" + name

    def fn_arg(self):
        """sin x, sin 2x, sin(x), sin^2 x."""
        if self.peek() in ("(", "{", "["):
            return self.atom()
        node = self.factor()
        while self.peek() and (self.peek()[0].isalnum() or self.peek() in ("\\pi", "\\theta")):
            node = ("mul", node, self.factor())
        return node

    def atom(self):
        tok = self.next()
        if tok[0].isdigit() or tok[0] == ".":
            return ("num", tok)
        if tok in ("(", "[", "{", "\\{"):
            return self.bracketed({"(": ")", "[": "]", "{": "}", "\\{": "\\}"}[tok])
        if tok == "|":
            self.bar_depth += 1
            node = self.expr()
            self.bar_depth -= 1
            self.expect("|")
            return ("fn", "abs", node, None)
        if tok.isalpha():
            name = tok + self.subscript()
            if self.peek() == "(" and (name in self.functions):
                self.i += 1
                return ("call", name, self.bracketed(")"))
            return ("sym", name)
        if tok == "\\frac":
            der = self.derivative()
            if der:
                return der
            top = self.group()
            return ("div", top, self.group())
        if tok == "\\sqrt":
            index = None
            if self.peek() == "[":
                self.i += 1
                index = self.bracketed("]")
            return ("fn", "sqrt", self.group(), index)
        if tok == "\\int":
            return self.integral()
        if tok == "\\lim":
            return self.limit()
        name = tok[1:]
        if name in ("pi", "infty"):
            return ("sym", name)
        if name in _GREEK:
            return ("sym", name + self.subscript())
        if name in _FUNCS:
            base = power = None
            for _ in range(2):
                if self.peek() == "_" and name == "log":
                    self.i += 1
                    base = self.group()
                elif self.peek() == "^":
                    self.i += 1
                    power = self.group()
            node_name = "arc" + name if power == ("neg", ("num", "1")) and name in ("sin", "cos", "tan") else name
            node = ("fn", node_name, self.fn_arg(), base)
            return node if power is None or node_name != name else ("pow", node, power)
        raise Unsupported(f"I don't support “{tok}” yet.")

    def derivative(self):
        """\\frac{d}{dx} body, or \\frac{dy}{dx} which has no body to evaluate."""
        if self.t[self.i:self.i + 5] == ["{", "d", "}", "{", "d"] and self.peek(6) == "}":
            var = self.peek(5)
            self.i += 7
            return ("diff", self.term(), var)
        return None

    def integral(self):
        lo = hi = None
        for _ in range(2):
            if self.peek() == "_":
                self.i += 1
                lo = self.group()
            elif self.peek() == "^":
                self.i += 1
                hi = self.group()
        end = next((k for k in range(self.i, len(self.t) - 1) if self.t[k] == "d" and self.t[k + 1].isalpha()), None)
        if end is None:
            raise Unsupported("The integral needs a “dx” at the end.")
        inner = _Parser(self.t[self.i:end] or ["1"], self.functions)
        body = inner.expr()
        if inner.peek() is not None:
            raise Unsupported("I can't read the integral.")
        var = self.t[end + 1]
        self.i = end + 2
        return ("int", body, var, lo, hi)

    def limit(self):
        self.expect("_")
        self.expect("{")
        var = self.next()
        if self.next() not in ("\\to", "\\rightarrow"):
            raise Unsupported("I can't read the limit.")
        to = self.expr()
        self.expect("}")
        return ("lim", self.term(), var, to)


_KNOWN = set(_FUNCS) | _GREEK | {"frac", "sqrt", "pi", "infty", "int", "lim"}


def symbol(name):
    return sp.Symbol(name)


def to_sympy(node, defs=None):
    """Build SymPy objects from a tree. `defs` maps function names to (var, tree)."""
    defs = defs or {}
    kind = node[0]
    go = lambda n: to_sympy(n, defs)
    if kind == "num":
        return sp.Rational(node[1])
    if kind == "sym":
        return {"pi": sp.pi, "e": sp.E, "i": sp.I, "infty": sp.oo}.get(node[1]) or symbol(node[1])
    if kind == "add":
        return go(node[1]) + go(node[2])
    if kind == "neg":
        return -go(node[1])
    if kind == "mul":
        return go(node[1]) * go(node[2])
    if kind == "div":
        bottom = go(node[2])
        if bottom == 0:
            raise Unsupported("That divides by zero.")
        return go(node[1]) / bottom
    if kind == "pow":
        base, exponent = go(node[1]), go(node[2])
        if exponent.is_number and (not exponent.is_finite or abs(exponent) > MAX_POWER):
            raise Unsupported("That power is too large to check.")
        if base == 0 and exponent.is_number and exponent.is_negative:
            raise Unsupported("That divides by zero.")
        return base ** exponent
    if kind == "fn":
        name, arg = node[1], go(node[2])
        if name == "sqrt":
            return sp.root(arg, go(node[3])) if node[3] else sp.sqrt(arg)
        if name == "log":
            return sp.log(arg, go(node[3]) if node[3] else 10)
        if name == "factorial":
            if not (arg.is_Integer and 0 <= arg <= 170):
                raise Unsupported("I can only check factorials of small whole numbers.")
            return sp.factorial(arg)
        return _FUNCS[name](arg)
    if kind == "call":
        if node[1] not in defs:
            raise Unsupported(f"I don't know what {node[1]} is defined as.")
        var, body = defs[node[1]]
        return to_sympy(body, {k: v for k, v in defs.items() if k != node[1]}).subs(symbol(var), go(node[2]))
    if kind == "diff":
        return sp.diff(go(node[1]), symbol(node[2]))
    if kind == "int":
        body, var = go(node[1]), symbol(node[2])
        result = sp.integrate(body, (var, go(node[3]), go(node[4])) if node[3] and node[4] else var)
        if result.has(sp.Integral):
            raise Unsupported("I can't evaluate that integral.")
        return result
    if kind == "lim":
        return sp.limit(go(node[1]), symbol(node[2]), go(node[3]))
    raise Unsupported("“±” is only supported in a list of solutions.")


def _split_top(tokens, seps):
    """Split a token list at separators that are not inside brackets."""
    parts, cur, depth = [], [], 0
    for tok in tokens:
        if tok in ("(", "[", "{", "\\{"):
            depth += 1
        elif tok in (")", "]", "}", "\\}"):
            depth -= 1
        if depth == 0 and tok in seps:
            parts.append(cur)
            cur = []
        else:
            cur.append(tok)
    return parts + [cur]


def _expand_pm(node):
    """Turn a tree containing ± into the two trees it stands for."""
    if not isinstance(node, tuple):
        return [node]
    if node[0] == "pm":
        return [("add", a, c) for a in _expand_pm(node[1]) for b in _expand_pm(node[2]) for c in (b, ("neg", b))]
    options = [()]
    for child in node:
        options = [o + (c,) for o in options for c in _expand_pm(child)]
        if len(options) > 4:
            raise Unsupported("Too many ± signs in one line.")
    return options


def parse_expr(text, functions=()):
    parser = _Parser(tokenize(text), functions)
    node = parser.expr()
    if parser.peek() is not None:
        raise Unsupported(f"I can't read “{parser.peek()}” here.")
    return node


def parse_line(text, functions=()):
    """Parse one written line.

    Returns {'kind': 'expr'|'relation'|'none', 'join': 'or'|'and',
             'parts': [[tree, op, tree, op, tree...], ...], 'continued': bool}
    """
    raw = re.sub(r"\\(?:text|mathrm)\s*\{([^{}]*)\}", r" \1 ", text)
    if re.fullmatch(r"\s*(no (real )?solutions?|\\emptyset|\\varnothing|∅)\s*\.?\s*", raw, re.I):
        return {"kind": "none", "real_only": "real" in raw.lower(), "join": "or", "parts": [], "continued": False}
    raw = re.sub(r"^\s*(\\therefore|\\Rightarrow|\\implies|\\to|=>|⇒|∴|so\b|then\b|thus\b)\s*", "", raw)
    raw = re.sub(r"^\s*(?:\(?\d{1,2}[.)]|[a-hA-H]\))\s+(?=\S)", "", raw)  # "3) " problem number
    join = "and" if re.search(r"(?<![a-zA-Z\\])and(?![a-zA-Z])|\\land|\\wedge", raw) else "or"
    raw = re.sub(r"(?<![a-zA-Z\\])(?:or|and)(?![a-zA-Z])|\\lor|\\vee|\\land|\\wedge|;", " , ", raw)
    if re.search(r"(?<![a-zA-Z\\])(?!sqrt|sin|cos|tan|log|abs|exp|arc|asin|acos|atan|sinh|cosh|tanh|sec|csc|cot|theta|infinity)[a-zA-Z]{4,}(?![a-zA-Z}])", raw):
        raise Unsupported("This line is mostly words, so there is nothing to calculate.")
    tokens = tokenize(raw)
    if not tokens:
        raise Unsupported("There is nothing on this line.")
    continued = tokens[0] == "="
    if continued:
        tokens = tokens[1:]
    parts = []
    for piece in _split_top(tokens, {","}):
        if not piece:
            continue
        sides, ops, cur, depth = [], [], [], 0
        for tok in piece:
            depth += (tok in ("(", "[", "{", "\\{")) - (tok in (")", "]", "}", "\\}"))
            if depth == 0 and tok in _REL:
                sides.append(cur)
                ops.append(_REL[tok])
                cur = []
            else:
                cur.append(tok)
        sides.append(cur)
        if any(not s for s in sides):
            raise Unsupported("One side of the relation is empty.")
        # f(x) = ... defines f; elsewhere f(3) uses that definition.
        names = set(functions)
        if len(sides) > 1 and len(sides[0]) == 4 and sides[0][0].isalpha() and sides[0][1] == "(" and sides[0][3] == ")" \
                and (sides[0][2].isalpha() or sides[0][0] in names) and sides[0][0] in "fghFGHPpqr":
            names.add(sides[0][0])
        trees = []
        for side in sides:
            parser = _Parser(list(side), names)
            tree = parser.expr()
            if parser.peek() is not None:
                raise Unsupported(f"I can't read “{parser.peek()}” here.")
            trees.append(tree)
        row = [trees[0]]
        for op, tree in zip(ops, trees[1:]):
            row += [op, tree]
        # "x = 2, 3" and "x = 1 ± √2" both list several solutions of x.
        if len(row) == 1 and parts and len(parts[-1]) == 3 and parts[-1][1] == "=":
            row = [parts[-1][0], "=", row[0]]
        variants = _expand_pm(tuple(row))
        parts += [list(v) for v in variants]
    variables = [p[0] for p in parts if len(p) == 3 and p[1] == "=" and p[0][0] == "sym"]
    if len(parts) > 1 and len(variables) == len(parts) and len({v[1] for v in variables}) == len(parts):
        join = "and"  # "x = 2, y = 3" is one point, not two alternatives
    return {"kind": "relation" if any(len(p) > 1 for p in parts) else "expr",
            "join": join, "parts": parts, "continued": continued}
