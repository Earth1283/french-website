import { expect, test } from '@playwright/test';

const BACKEND_URL = 'https://localhost:8443';
const run = Date.now();

test('a same-origin invitation connects automatically and keeps the join code', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const code = 'GEZ6-4F4T';
  await page.route(`${origin}/api/health`, route =>
    route.fulfill({ json: { ok: true, name: 'French Classroom Server' } }),
  );

  await page.goto('/#/classes/connect?' + new URLSearchParams({ server: origin, code }));
  await expect(page).toHaveURL(/#\/classes\/auth$/);
  await expect(page.getByRole('button', { name: 'Sign Up' })).toBeVisible();
  expect(await page.evaluate(url => sessionStorage.getItem('join:' + url), origin)).toBe(code);
});

test('teacher creates a class, student joins and completes an assignment', async ({ page, context, baseURL }) => {
  const teacherUsername = `teacher-${run}`;
  const studentUsername = `student-${run}`;

  await page.goto('/#/classes/connect');
  await page.getByPlaceholder('https://192.168.1.42:8443').fill(BACKEND_URL);
  await page.getByRole('button', { name: 'Connect' }).click();

  await expect(page.getByText('Trust this server')).toBeVisible();
  const [healthTab] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Open server page' }).click(),
  ]);
  await healthTab.close();
  await page.getByRole('button', { name: "I trusted it — Continue" }).click();

  await expect(page).toHaveURL(/#\/classes\/auth/);
  await page.getByRole('button', { name: "I'm the Teacher" }).click();
  await page.getByRole('button', { name: 'Sign Up' }).click();
  await page.getByPlaceholder('Name', { exact: true }).fill('Playwright Teacher');
  await page.getByPlaceholder('Username', { exact: true }).fill(teacherUsername);
  await page.getByPlaceholder('Password').fill('supersecret1');
  await page.getByRole('button', { name: 'Create Account' }).click();
  await page.getByRole('button', { name: "I've saved it — Continue" }).click();

  await expect(page).toHaveURL(/#\/classes$/);
  await page.getByPlaceholder('New class name, e.g. Period 1').fill('Playwright Class');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('Playwright Class')).toBeVisible();

  await page.getByText('Playwright Class').click();
  const joinCode = (await page.locator('span.font-mono').first().innerText()).trim();
  expect(joinCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

  await page.goto('/#/classes/content/new');
  await page.getByPlaceholder('Title', { exact: true }).fill('Greetings');
  await page.getByPlaceholder('Prompt').fill('How do you say hello?');
  await page.getByPlaceholder('Correct answer', { exact: true }).fill('Bonjour');
  await page.getByPlaceholder('Options, comma-separated (include the correct answer)').fill('Bonjour, Merci, Au revoir');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/#\/classes\/[^/]+$/);

  await page.goto(`/#/classes`);
  await page.getByText('Playwright Class').click();
  await page.getByRole('tab', { name: /Assignments/ }).click();
  await page.getByRole('button', { name: 'Assign content' }).click();
  await page.getByRole('button', { name: /Greetings/ }).click();
  await expect(page.getByRole('link', { name: /Greetings/ })).toBeVisible();

  const studentContext = await page.context().browser()!.newContext({ baseURL, ignoreHTTPSErrors: true });
  const studentPage = await studentContext.newPage();
  await studentPage.goto('/#/classes/connect');
  await studentPage.getByPlaceholder('https://192.168.1.42:8443').fill(BACKEND_URL);
  await studentPage.getByRole('button', { name: 'Connect' }).click();
  const [studentHealthTab] = await Promise.all([
    studentContext.waitForEvent('page'),
    studentPage.getByRole('link', { name: 'Open server page' }).click(),
  ]);
  await studentHealthTab.close();
  await studentPage.getByRole('button', { name: "I trusted it — Continue" }).click();

  await studentPage.getByRole('button', { name: 'Sign Up' }).click();
  await studentPage.getByPlaceholder('Name', { exact: true }).fill('Playwright Student');
  await studentPage.getByPlaceholder('Username', { exact: true }).fill(studentUsername);
  await studentPage.getByPlaceholder('Password').fill('studentpass1');
  await studentPage.getByRole('button', { name: 'Create Account' }).click();
  await studentPage.getByRole('button', { name: "I've saved it — Continue" }).click();

  await expect(studentPage).toHaveURL(/#\/classes$/);
  await studentPage.getByPlaceholder('Join code, e.g. GEZ6-4F4T').fill(joinCode);
  await studentPage.getByRole('button', { name: 'Join' }).click();
  await expect(studentPage.getByText('Playwright Class')).toBeVisible();
  await expect(studentPage.getByText('Greetings')).toBeVisible();

  const studentHome = studentPage.url();
  await studentPage.getByText('Greetings', { exact: true }).click();
  await studentPage.getByRole('button', { name: "Let's go!" }).click();
  await studentPage.getByText('Bonjour', { exact: true }).click();
  await expect(studentPage.getByText('Nice work!')).toBeVisible({ timeout: 5000 });

  await page.goto(`/#/classes`);
  await page.getByText('Playwright Class').click();
  await page.getByRole('tab', { name: /Roster/ }).click();
  await expect(page.getByText('Playwright Student')).toBeVisible();
  await expect(page.getByText('1/1')).toBeVisible();
  await expect(page.getByText('Active today')).toBeVisible();

  await page.getByRole('tab', { name: /Overview/ }).click();
  await page.getByRole('button', { name: 'New announcement' }).click();
  await page.getByPlaceholder('Title, e.g. Quiz on Friday').fill('Bring your dictionary');
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText('Bring your dictionary')).toBeVisible();

  await page.getByRole('tab', { name: /Assignments/ }).click();
  await page.getByRole('button', { name: 'Set due date' }).click();
  await page.getByLabel('Due date').fill('2030-01-15');
  await expect(page.getByText(/Due Jan 15/)).toBeVisible();

  await studentPage.goto(studentHome);
  await expect(studentPage.getByText('Bring your dictionary')).toBeVisible();

  await page.getByRole('button', { name: 'Hide from students' }).click();
  await expect(page.getByText('hidden from students')).toBeVisible();
  await studentPage.reload();
  await expect(studentPage.getByText('Playwright Class')).toBeVisible();
  await expect(studentPage.getByText('Greetings')).toHaveCount(0);

  await page.getByRole('button', { name: 'Rename class' }).click();
  await page.getByLabel('Class name').fill('Renamed Class');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Renamed Class' })).toBeVisible();

  await page.goto("/#/workspace/grades");
  await expect(page.getByRole("table")).toContainText("Playwright Student");
  await expect(page.getByRole("table")).toContainText("100%");
  await studentPage.goto("/#/");
  await expect(studentPage.getByRole("heading", {name: "My classes"})).toBeVisible();
  await studentPage.getByRole("link", {name: /Renamed Class/}).click();
  await expect(studentPage.getByRole("button", {name: "Classwork"})).toBeVisible();
  await studentContext.close();
});
