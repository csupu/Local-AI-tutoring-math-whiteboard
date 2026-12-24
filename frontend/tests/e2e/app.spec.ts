/** The whole app in a real browser. The reader and the checker are real; AI services are stand-ins and say so. */
import { expect, test, type Page } from '@playwright/test';
import { draw, write } from '../pen.mjs';

const math = (page: Page) => page.locator('.step annotation').allTextContents().then((all) => all.map((t) => t.replace(/\s/g, '')));

async function blank(page: Page) {
  await page.goto('/#/home');
  await page.getByRole('button', { name: 'New whiteboard' }).first().click();
  await page.locator('.tl-canvas').waitFor();
  await page.waitForTimeout(500);
}

const settings = (page: Page, value: object) => page.addInitScript((v) => {
  if (!localStorage.getItem('mathtutor.settings')) localStorage.setItem('mathtutor.settings', JSON.stringify({ setup: { step: 0, done: true }, ...v }));
}, value);

test('the demo works with no account, key or download', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Try the demo').click();
  await expect(page.getByText('This is a demo.')).toBeVisible();
  await page.getByRole('tab', { name: 'My steps' }).click();
  await expect(page.locator('.step.incorrect')).toHaveCount(1);
  await expect(page.locator('.step.verified')).toHaveCount(2);
  await page.getByRole('tab', { name: 'Tutor' }).click();
  const shapes = page.locator('.tl-shape');
  const before = await shapes.count();
  await page.getByRole('button', { name: 'Circle my mistake' }).click();
  await expect.poll(() => shapes.count()).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Remove drawing' }).click();
  await expect(shapes).toHaveCount(before);
});

test('handwriting is read, marked, corrected and still there after a reload', async ({ page }) => {
  await blank(page);
  await draw(page, write('2x+6=14', 1), 200, 180);
  await draw(page, write('2x=8', 2), 200, 290);
  await draw(page, write('x=5', 3), 200, 400);
  await expect(page.locator('.step.incorrect')).toHaveCount(1, { timeout: 40_000 });
  expect(await math(page)).toEqual(['2x+6=14', '2x=8', 'x=5']);
  await page.locator('.step-line').nth(2).click();
  await page.getByLabel('What did you write?').fill('x=4');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.step.incorrect')).toHaveCount(0);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Corrected by you')).toBeVisible();
  expect((await math(page)).at(-1)).toBe('x=4');
  // More ink on a corrected line must not replace the correction.
  await draw(page, write('1', 4), 340, 400);
  await page.waitForTimeout(3500);
  expect((await math(page)).at(-1)).toBe('x=4');
});

test('drawing, undo, erase and export', async ({ page }) => {
  await blank(page);
  const shapes = page.locator('.tl-shape');
  await draw(page, write('1', 1, 80), 300, 300);
  await expect(shapes).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(shapes).toHaveCount(0);
  await page.keyboard.press('Control+y');
  await expect(shapes).toHaveCount(1);
  for (const kind of ['PNG', 'SVG', 'PDF']) {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('.menu-list button', { hasText: kind }).click()]);
    expect(file.suggestedFilename()).toContain(`.${kind.toLowerCase()}`);
  }
  await page.keyboard.press('e');
  await draw(page, [[[-20, 40], [0, 40], [30, 40]]], 300, 300);
  await expect(shapes).toHaveCount(0);
});

test('setup can be left and resumed, and ends on the home page', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Get started').click();
  await page.getByText('No AI', { exact: true }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'About you' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'About you' })).toBeVisible();
  for (const title of ['This device', 'AI providers', 'Reading and tutoring', 'Your handwriting', 'Try it out']) {
    await page.locator('.setup-foot .button.main').click();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page).toHaveURL(/#\/home/);
});

test('practice is graded exactly and shows up in progress', async ({ page }) => {
  await settings(page, {});
  await page.goto('/#/practice?topic=linear');
  await page.getByLabel('Number of problems').selectOption('3');
  await page.getByRole('button', { name: 'Start' }).click();
  for (let i = 0; i < 3; i += 1) {
    const latex = await page.locator('.problem-math annotation').textContent();
    const { result } = (await (await page.request.post('/api/math/solve', { data: { latex } })).json()) as { result: { answer: string } };
    const answer = page.locator('.math-input input');
    if (!i) {
      await answer.fill('9999');
      await page.getByRole('button', { name: 'Check' }).click();
      await expect(page.locator('main .notice')).toContainText('Not quite');
    }
    await answer.fill(result.answer);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.locator('main .notice')).toContainText('Right');
    await page.getByRole('button', { name: i < 2 ? 'Next problem' : 'See results' }).click();
    if (i < 2) await expect(page.getByText(`Problem ${i + 2} of 3`)).toBeVisible();
  }
  await page.getByText('See my progress').click();
  await expect(page.getByText('2 of 3')).toBeVisible();
});

test('a stand-in tutor answers, and the checker takes over when it is gone', async ({ page }) => {
  await settings(page, { connections: [{ id: 'mine', kind: 'custom', url: 'http://localhost:9/v1' }], tutor: 'mine/stand-in' });
  let up = true;
  await page.route('http://localhost:9/v1/**', (r) => {
    if (!up) return r.abort();
    if (r.request().url().endsWith('/models')) return r.fulfill({ json: { data: [{ id: 'stand-in' }] } });
    return r.fulfill({ contentType: 'text/event-stream', body: 'data: {"choices":[{"delta":{"content":"What undoes $\\\\times 2$?"}}]}\n\ndata: [DONE]\n\n' });
  });
  await blank(page);
  await page.getByRole('button', { name: 'Type a step' }).click();
  await page.locator('.math-input input').first().fill('2x=8');
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Tutor' }).click();
  await page.getByRole('button', { name: 'Ask me a question that moves me forward' }).click();
  await expect(page.locator('.message').last()).toContainText('What undoes');
  up = false;
  await page.getByRole('button', { name: 'Ask me a question that moves me forward' }).click();
  await expect(page.locator('.message').last()).toContainText("MathTutor's own checker instead");
});

test('sessions can be renamed, found, copied and deleted', async ({ page }) => {
  await settings(page, {});
  await blank(page);
  await page.getByLabel('Session title').fill('Homework 4');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.goto('/#/sessions');
  const options = page.getByRole('button', { name: /^Options for/ }).first();
  await options.click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByText('Homework 4 (copy)').first()).toBeVisible();
  await page.goto('/#/sessions');
  await page.getByRole('searchbox').or(page.getByPlaceholder(/Search/)).first().fill('copy');
  await expect(page.getByText('Homework 4', { exact: true })).toHaveCount(0);
  await options.click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Homework 4 (copy)')).toHaveCount(0);
});

test('handwriting and help can go through another AI by copy and paste', async ({ page }) => {
  await settings(page, {});
  await blank(page);
  await draw(page, write('2x=8', 2), 200, 200);
  await expect(page.locator('.step')).toHaveCount(1, { timeout: 40_000 });
  const open = async () => {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Use another AI by copy and paste' }).click();
  };
  await open();
  await expect(page.getByAltText('The picture to copy')).toBeVisible();
  await expect(page.getByLabel('Message to copy')).toHaveValue(/2 ?x/);
  await page.getByLabel('Reply from ChatGPT').fill('Divide both sides by $2$.');
  await page.getByRole('button', { name: 'Add to the conversation' }).click();
  await page.getByRole('tab', { name: 'Tutor' }).click();
  await expect(page.locator('.message').last()).toContainText('Divide both sides');
  await open();
  await page.getByText('My handwriting as text').click();
  await page.getByLabel('Reply from ChatGPT').fill('```latex\n2x=6\n```');
  await page.getByRole('button', { name: 'Use this text' }).click();
  await page.getByRole('tab', { name: 'My steps' }).click();
  await expect.poll(() => math(page)).toEqual(['2x=6']);
});

for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['tablet', { width: 820, height: 1180 }]] as const) {
  test(`every page fits a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await settings(page, {});
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const path of ['', 'home', 'sessions', 'practice', 'progress', 'library', 'library/quadratics', 'providers', 'settings', 'settings/handwriting', 'help', 'help/benchmark', 'setup']) {
      await page.goto(`/#/${path}`);
      await expect(page.locator('h1').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
}

test('an account carries work to another device, and not to another person', async ({ browser }) => {
  const url = 'http://localhost:5191';
  const name = `student${Date.now()}`;
  const enter = async (page: Page, who: string, how: string) => {
    await page.goto(`${url}/#/settings/account`);
    await page.getByLabel('Username').fill(who);
    await page.getByLabel('Password').fill('a long test password');
    await page.getByRole('button', { name: how }).click();
  };
  const laptop = await (await browser.newContext()).newPage();
  await settings(laptop, { sync: true });
  await laptop.goto(`${url}/#/home`);
  await laptop.getByRole('button', { name: 'New whiteboard' }).first().click();
  await laptop.getByLabel('Session title').fill('Travels with me');
  await laptop.keyboard.press('Enter');
  await expect(laptop.getByText('Saved', { exact: true })).toBeVisible();
  await enter(laptop, name, 'Create account');
  await expect(laptop.getByText('Last synced')).toBeVisible();

  const phone = await (await browser.newContext()).newPage();
  await settings(phone, { sync: true });
  await enter(phone, name, 'Sign in');
  await expect(phone.getByText('Last synced')).toBeVisible();
  await phone.goto(`${url}/#/sessions`);
  await expect(phone.getByText('Travels with me').first()).toBeVisible();

  await phone.goto(`${url}/#/settings/account`);
  await phone.getByRole('button', { name: 'Sign out', exact: true }).click();
  await enter(phone, `${name}b`, 'Create account');
  await expect(phone.getByText(`belongs to ${name}`)).toBeVisible();
});
