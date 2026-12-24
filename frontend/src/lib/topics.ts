/** The learning library. Topic ids match the problem generators in backend/mathcore/practice.py. */

interface Entry {
  label: string;
  course: string;
  idea: string;
  rules: { name: string; latex: string }[];
  /** Solved live by the step engine, so the worked example is always checked. */
  example?: string;
  mistakes: string[];
}

export const TOPICS = {
  arithmetic: {
    label: 'Order of operations', course: 'Middle school mathematics',
    idea: 'Everyone has to work an expression out in the same order to get the same answer: parentheses, then powers, then multiplying and dividing from left to right, then adding and subtracting from left to right.',
    rules: [{ name: 'Parentheses first', latex: '2(3 + 4) = 2 \\cdot 7 = 14' }, { name: 'A minus outside a power', latex: '-3^2 = -9, \\quad (-3)^2 = 9' }],
    mistakes: ['Adding before multiplying in something like $4 + 5 \\cdot 2$.', 'Reading $-3^2$ as $(-3)^2$.'],
  },
  fractions: {
    label: 'Fractions', course: 'Middle school mathematics',
    idea: 'Fractions can only be added when the pieces are the same size, so rewrite them with a common denominator first. Multiplying needs no common denominator.',
    rules: [{ name: 'Add', latex: '\\frac{a}{b} + \\frac{c}{d} = \\frac{ad + bc}{bd}' }, { name: 'Multiply', latex: '\\frac{a}{b} \\cdot \\frac{c}{d} = \\frac{ac}{bd}' }, { name: 'Divide', latex: '\\frac{a}{b} \\div \\frac{c}{d} = \\frac{a}{b} \\cdot \\frac{d}{c}' }],
    mistakes: ['Adding the tops and the bottoms: $\\frac12 + \\frac13$ is not $\\frac25$.', 'Flipping the first fraction instead of the second when dividing.'],
  },
  linear: {
    label: 'Linear equations', course: 'Algebra 1', example: '3x + 5 = 20',
    idea: 'An equation says two sides are equal. Do the same thing to both sides and they stay equal, so undo each operation until the variable is alone.',
    rules: [{ name: 'Undo adding', latex: 'x + a = b \\Rightarrow x = b - a' }, { name: 'Undo multiplying', latex: 'ax = b \\Rightarrow x = \\frac{b}{a}, \\; a \\ne 0' }],
    mistakes: ['Moving a term across the equals sign without changing its sign.', 'Dividing only one term on a side instead of the whole side.'],
  },
  inequalities: {
    label: 'Inequalities', course: 'Algebra 1', example: '-2x + 3 < 11',
    idea: 'Solve an inequality like an equation, with one extra rule: multiplying or dividing by a negative number turns the sign around.',
    rules: [{ name: 'Negative factor', latex: '-2x < 8 \\Rightarrow x > -4' }],
    mistakes: ['Forgetting to turn the sign around after dividing by a negative number.'],
  },
  systems: {
    label: 'Systems of equations', course: 'Algebra 1',
    idea: 'The solution must make both equations true at once. Combine the equations so one variable disappears, solve for the other, then substitute back.',
    rules: [{ name: 'Substitution', latex: 'y = 2x,\\; x + y = 6 \\Rightarrow x + 2x = 6' }, { name: 'Elimination', latex: '(x + y) + (x - y) = 2x' }],
    mistakes: ['Subtracting equations but only changing the sign of the first term.', 'Stopping after finding one of the two variables.'],
  },
  exponents: {
    label: 'Exponent rules', course: 'Algebra 1',
    idea: 'A power counts repeated factors, so multiplying powers of the same base adds the counts.',
    rules: [{ name: 'Multiply', latex: 'a^m a^n = a^{m+n}' }, { name: 'Divide', latex: '\\frac{a^m}{a^n} = a^{m-n}' }, { name: 'Power of a power', latex: '(a^m)^n = a^{mn}' }, { name: 'Negative power', latex: 'a^{-n} = \\frac{1}{a^n}' }],
    mistakes: ['Multiplying exponents when the powers are multiplied: $x^2 x^3$ is $x^5$.', 'Forgetting to raise the number too: $(2x)^3 = 8x^3$.'],
  },
  geometry: {
    label: 'Triangles and solids', course: 'Geometry',
    idea: 'In a right triangle the squares on the two shorter sides add up to the square on the longest side. Areas use two lengths, volumes use three.',
    rules: [{ name: 'Pythagoras', latex: 'a^2 + b^2 = c^2' }, { name: 'Triangle area', latex: 'A = \\tfrac12 bh' }, { name: 'Cylinder volume', latex: 'V = \\pi r^2 h' }],
    mistakes: ['Using the longest side as $a$ or $b$.', 'Using the diameter where the formula needs the radius.'],
  },
  polynomials: {
    label: 'Expanding polynomials', course: 'Algebra 2',
    idea: 'Every term in the first parentheses multiplies every term in the second. Then collect the terms with the same power.',
    rules: [{ name: 'Square of a sum', latex: '(a + b)^2 = a^2 + 2ab + b^2' }, { name: 'Difference of squares', latex: '(a + b)(a - b) = a^2 - b^2' }],
    mistakes: ['Leaving out the middle term: $(x + 3)^2$ is not $x^2 + 9$.', 'Distributing a minus sign to the first term only.'],
  },
  factoring: {
    label: 'Factoring', course: 'Algebra 2', example: 'x^2 + 5x + 6',
    idea: 'Factoring is expanding in reverse. Take out a common factor first, then look for two numbers with the right product and the right sum.',
    rules: [{ name: 'Simple quadratic', latex: 'x^2 + (p+q)x + pq = (x + p)(x + q)' }, { name: 'Difference of squares', latex: 'a^2 - b^2 = (a - b)(a + b)' }],
    mistakes: ['Finding numbers with the right product but the wrong sum.', 'Missing a common factor at the start.'],
  },
  quadratics: {
    label: 'Quadratic equations', course: 'Algebra 2', example: 'x^2 - 5x + 6 = 0',
    idea: 'Get zero on one side. If the other side factors, each factor gives a solution. If not, use the quadratic formula.',
    rules: [{ name: 'Quadratic formula', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' }, { name: 'Number of solutions', latex: 'b^2 - 4ac > 0:\\ \\text{two}, \\quad = 0:\\ \\text{one}, \\quad < 0:\\ \\text{no real ones}' }],
    mistakes: ['Dividing both sides by $x$, which loses the solution $x = 0$.', 'Forgetting $\\pm$ after taking a square root.'],
  },
  rational: {
    label: 'Rational expressions', course: 'Algebra 2',
    idea: 'Treat them like number fractions. Factor the top and bottom, then cancel factors that multiply the whole top and the whole bottom.',
    rules: [{ name: 'Cancel a factor', latex: '\\frac{(x-2)(x+3)}{x-2} = x + 3, \\; x \\ne 2' }],
    mistakes: ['Cancelling terms instead of factors: $\\frac{x + 3}{3}$ is not $x$.', 'Forgetting values that make the original denominator zero.'],
  },
  radicals: {
    label: 'Radicals', course: 'Algebra 2',
    idea: 'Pull perfect squares out of a square root. When you square both sides of an equation, check the answers, because squaring can create false ones.',
    rules: [{ name: 'Product', latex: '\\sqrt{ab} = \\sqrt a \\, \\sqrt b, \\; a, b \\ge 0' }, { name: 'Square of a variable', latex: '\\sqrt{x^2} = |x|' }],
    mistakes: ['Splitting a sum: $\\sqrt{a + b}$ is not $\\sqrt a + \\sqrt b$.', 'Keeping a solution that fails in the original equation.'],
  },
  complex: {
    label: 'Complex numbers', course: 'Algebra 2',
    idea: 'The number $i$ satisfies $i^2 = -1$. Add and multiply as usual, and replace $i^2$ whenever it appears.',
    rules: [{ name: 'Definition', latex: 'i^2 = -1' }, { name: 'Conjugates', latex: '(a + bi)(a - bi) = a^2 + b^2' }],
    mistakes: ['Leaving $i^2$ in the answer, or replacing it with $1$.'],
  },
  logarithms: {
    label: 'Logarithms and exponentials', course: 'Precalculus',
    idea: 'A logarithm answers "what power?". $\\log_b x = y$ means exactly the same as $b^y = x$.',
    rules: [{ name: 'Product', latex: '\\log_b(xy) = \\log_b x + \\log_b y' }, { name: 'Power', latex: '\\log_b(x^n) = n \\log_b x' }],
    mistakes: ['Splitting a sum: $\\log(x + y)$ is not $\\log x + \\log y$.', 'Accepting a solution that makes the inside of a logarithm negative.'],
  },
  functions: {
    label: 'Functions', course: 'Precalculus',
    idea: 'A function is a rule. $f(3)$ means replace every $x$ in the rule with $3$, and $f(g(x))$ means do $g$ first.',
    rules: [{ name: 'Composition', latex: '(f \\circ g)(x) = f(g(x))' }, { name: 'Shift right by h, up by k', latex: 'y = f(x - h) + k' }],
    mistakes: ['Treating $f(x + 2)$ as $f(x) + 2$.', 'Forgetting parentheses when substituting a negative number.'],
  },
  trigonometry: {
    label: 'Trigonometric values', course: 'Trigonometry',
    idea: 'On the unit circle, cosine is the horizontal coordinate and sine is the vertical one. The special angles come from two triangles.',
    rules: [{ name: 'Identity', latex: '\\sin^2\\theta + \\cos^2\\theta = 1' }, { name: 'Special values', latex: '\\sin\\tfrac{\\pi}{6} = \\tfrac12, \\; \\sin\\tfrac{\\pi}{4} = \\tfrac{\\sqrt2}{2}, \\; \\sin\\tfrac{\\pi}{3} = \\tfrac{\\sqrt3}{2}' }],
    mistakes: ['Mixing up degrees and radians.', 'Losing the sign in the second, third or fourth quadrant.'],
  },
  derivatives: {
    label: 'Derivatives', course: 'Calculus',
    idea: 'The derivative is the slope of the curve at each point. Bring the power down, lower it by one, and use the chain rule for functions inside functions.',
    rules: [{ name: 'Power', latex: '\\frac{d}{dx} x^n = n x^{n-1}' }, { name: 'Product', latex: '(uv)\' = u\'v + uv\'' }, { name: 'Chain', latex: '\\frac{d}{dx} f(g(x)) = f\'(g(x))\\, g\'(x)' }],
    mistakes: ['Forgetting the inside derivative in the chain rule.', 'Multiplying derivatives in a product: $(uv)\'$ is not $u\'v\'$.'],
  },
  integrals: {
    label: 'Definite integrals', course: 'Calculus',
    idea: 'A definite integral adds up area with a sign. Find a function whose derivative is the one you have, then subtract its values at the two ends.',
    rules: [{ name: 'Power', latex: '\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + C, \\; n \\ne -1' }, { name: 'Evaluate', latex: '\\int_a^b f(x)\\,dx = F(b) - F(a)' }],
    mistakes: ['Subtracting in the wrong order.', 'Dividing by the old power instead of the new one.'],
  },
  statistics: {
    label: 'Mean and probability', course: 'Statistics',
    idea: 'The mean shares a total equally. A probability compares the outcomes you want with all the outcomes that are equally likely.',
    rules: [{ name: 'Mean', latex: '\\bar{x} = \\frac{x_1 + x_2 + \\dots + x_n}{n}' }, { name: 'Probability', latex: 'P = \\frac{\\text{outcomes you want}}{\\text{all outcomes}}' }],
    mistakes: ['Dividing by the wrong count.', 'Adding probabilities of two events that should be multiplied.'],
  },
} satisfies Record<string, Entry>;

export type TopicId = keyof typeof TOPICS;
export const TOPIC_IDS = Object.keys(TOPICS) as TopicId[];
export const topic = (id: TopicId): Entry => TOPICS[id];
export const isTopic = (id: string): id is TopicId => id in TOPICS;

export const MISTAKES: Record<string, { label: string; topic?: TopicId }> = {
  sign: { label: 'Sign errors', topic: 'linear' },
  distribution: { label: 'Distributing', topic: 'polynomials' },
  cancel: { label: 'Cancelling terms', topic: 'rational' },
  factoring: { label: 'Factoring', topic: 'factoring' },
  extraneous: { label: 'Extra solutions', topic: 'radicals' },
  lost: { label: 'Lost solutions', topic: 'quadratics' },
  arithmetic: { label: 'Arithmetic slips', topic: 'arithmetic' },
  power: { label: 'Powers of sums', topic: 'polynomials' },
  radical: { label: 'Square roots of sums', topic: 'radicals' },
  inequality: { label: 'Turning an inequality around', topic: 'inequalities' },
  one_side: { label: 'Changing only one side', topic: 'linear' },
  other: { label: 'Invalid steps' },
};
