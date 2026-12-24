"""Accuracy tests for the verification engine."""
import pytest

from mathcore import call
from mathcore.practice import TOPICS


def verdicts(*lines):
    out = call("check", {"lines": list(lines)})["result"]
    return [s["status"] for s in out["steps"]], out


@pytest.mark.parametrize("lines", [
    ["2x+3=11", "2x=8", "x=4"],
    [r"3\left(x-2\right)=15", "3x-6=15", "3x=21", "x=7"],
    ["x^2+5x+6=0", "(x+2)(x+3)=0", "x=-2, x=-3"],
    ["x^2+5x+6=0", "x=-2 or x=-3"],
    ["x^2=9", r"x=\pm 3"],
    ["x^2+4=0", "x^2=-4", r"x=\pm 2i"],
    [r"x^2-6x+7=0", r"x=\frac{6\pm\sqrt{36-28}}{2}", r"x=3\pm\sqrt{2}"],
    ["(x+2)^2", "x^2+4x+4"],
    [r"\frac{x^2-4}{x-2}", "x+2"],
    ["2x+1<7", "2x<6", "x<3"],
    ["-2x<6", "x>-3"],
    ["x+y=5, x-y=1", "2x=6", "x=3", "y=2"],
    ["x+y=5", "x-y=1", "x=3, y=2"],
    ["y-2=3(x-1)", "y=3x-1"],
    [r"\sqrt{50}", r"5\sqrt{2}"],
    [r"\sqrt{x+3}=5", "x+3=25", "x=22"],
    [r"\frac{1}{2}+\frac{1}{3}", r"\frac{5}{6}"],
    ["f(x)=x^2+1", "f(3)=10"],
    ["2(3+4)", "=2(7)", "=14"],
    [r"\frac{d}{dx}(x^3)=3x^2"],
    [r"\int 2x dx = x^2+C"],
    [r"\log_2(8)", "3"],
    [r"2^{x}=8", "x=3"],
    [r"\sin^2 x+\cos^2 x", "1"],
    ["|x-1|=4", "x=5, x=-3"],
    ["(3+2i)(1-i)", "3-3i+2i-2i^2", "5-i"],
    ["2x+4=2(x+2)", "2x+4=2x+4"],
    ["x+1=x+2", "no solution"],
])
def test_correct_work(lines):
    statuses, out = verdicts(*lines)
    assert set(statuses) <= {"given", "verified"}, out
    assert out["first_error"] is None


@pytest.mark.parametrize("lines,index,mistake", [
    (["2x+3=11", "2x=14", "x=7"], 1, "sign"),
    (["3(x-2)=15", "3x-2=15"], 1, "distribution"),
    (["-2(x-3)=8", "-2x-6=8"], 1, "sign"),
    (["(x+3)^2", "x^2+9"], 1, "power"),
    ([r"\frac{x+6}{6}", "x"], 1, "cancel"),
    (["x^2=5x", "x=5"], 1, "lost"),
    (["x^2=9", "x=3"], 1, "lost"),
    (["x^2+5x+6", "(x+1)(x+6)"], 1, "factoring"),
    (["-2x<6", "x<-3"], 1, "inequality"),
    (["2x=8", "x=5"], 1, "arithmetic"),
    ([r"\sqrt{x+3}=x-3", "x+3=(x-3)^2", "x=1, x=6"], 2, "extraneous"),
    ([r"\sqrt{x^2+9}", "x+3"], 1, None),
    (["x+y=5", "x-y=1", "x=4"], 2, "other"),
    (["f(x)=x^2+1", "f(3)=9"], 1, None),
    (["2(7)=15"], 0, "arithmetic"),
])
def test_first_mistake(lines, index, mistake):
    _, out = verdicts(*lines)
    assert out["first_error"] == index, out
    if mistake:
        assert out["steps"][index]["mistake"] == mistake, out


def test_later_steps_judged_on_their_own():
    statuses, _ = verdicts("2x+3=11", "2x=14", "x=7")
    assert statuses == ["given", "incorrect", "verified"]


def test_domain_restriction_is_reported():
    _, out = verdicts(r"\frac{x^2-4}{x-2}", "x+2")
    assert r"\ne 2" in out["steps"][1]["note"]


@pytest.mark.parametrize("text", ['__import__("os").system("x")', "x.__class__", "9^{9^{9}}", "((((", r"\foo{x}", "this is a sentence", "", "x" * 700, "{" * 300])
def test_unsafe_or_unreadable_input_is_refused(text):
    _, out = verdicts(text)
    assert out["steps"][0]["status"] == "unsupported"


@pytest.mark.parametrize("topic", TOPICS)
def test_generated_problems(topic):
    for difficulty in (1, 2, 3):
        for seed in range(6):
            problem = call("generate", {"topic": topic, "difficulty": difficulty, "seed": seed, "choices": seed % 2})
            assert "result" in problem, (topic, difficulty, seed, problem)
            problem = problem["result"]
            assert call("grade", {"problem": problem, "answer": problem["answer"]})["result"]["status"] == "verified"
            assert call("grade", {"problem": problem, "answer": "x=991" if problem["kind"] == "solve" else "x=991, y=3" if problem["kind"] == "system" else "991"})["result"]["status"] != "verified"
            if "choices" in problem:
                good = [c for c in problem["choices"] if call("grade", {"problem": problem, "answer": c})["result"]["status"] == "verified"]
                assert good == [problem["answer"]]


def test_solve_and_claims():
    assert call("solve", {"latex": "2x+3=11"})["result"]["answer"] == "x = 4"
    assert len(call("solve", {"latex": "x^2-5x+6=0"})["result"]["steps"]) == 2
    assert call("claims", {"problem": "2x+3=11", "claims": ["x=4", "x=7", "y=2"]})["result"] == {"checked": 2, "wrong": ["x=7"]}


def test_sample_has_gaps():
    points = call("sample", {"expr": r"y=\frac{1}{x}", "min": -1, "max": 1, "count": 2})["result"]["points"]
    assert points == [[-1.0, -1.0], [0.0, None], [1.0, 1.0]]


def test_factored_form_is_required():
    p = {"kind": "expr", "answer": r"2 \left(x + 1\right) \left(x + 2\right)", "form": "factored"}
    grade = lambda a: call("grade", {"problem": p, "answer": a})["result"]["status"]
    assert grade("2(x+1)(x+2)") == "verified"
    assert grade("(2x+2)(x+2)") == "ambiguous"
    assert grade("2x^2+6x+4") == "ambiguous"
