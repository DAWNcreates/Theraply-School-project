import { expect, test } from '@playwright/test';
import { Api, eventually } from '../lib/api';
import { AppointmentsPage, CarePage, JournalPage, OnboardingPage, SignInPage } from '../pages/pages';

/**
 * Acceptance scenarios (Given/When/Then), driven through the browser like a person would, with
 * the API used only to set up what the scenario takes for granted.
 */
let api: Api;
test.beforeAll(async () => {
  api = await Api.create();
});
test.afterAll(async () => {
  await api.resetClock();
  await api.dispose();
});

async function modelAvailable(): Promise<boolean> {
  const patient = await api.register('probe-model', 'PATIENT');
  await api.consent(patient, 'AI_PROCESSING');
  await api.ok('PUT', '/ai/settings', patient.token, { personalRag: true });
  const answer = await api.ok('POST', '/ai/ask', patient.token, { question: 'Bonjour', language: 'fr' });
  return answer.blocked === false;
}

test('TC-ACC-PAT-001 Contractual journey of BRIEF §1, end to end @smoke', async ({ page, browser }) => {
  const therapist = await api.verifiedTherapist('TC-ACC-PAT-001');
  const patient = await api.register('TC-ACC-PAT-001', 'PATIENT');

  await new SignInPage(page).signIn(patient.email, patient.password);
  await test.step('onboarding → matching → choose a therapist', async () => {
    await new OnboardingPage(page).complete();
    const care = new CarePage(page);
    await care.findMatches();
    await care.chooseFirst();
  });
  await test.step('book an appointment', async () => {
    await new AppointmentsPage(page).bookFirstSlot();
  });
  await test.step('messaging', async () => {
    await page.goto('/app/messages');
    await page.getByPlaceholder('Write a message').fill('Bonjour, première prise de contact (TC-ACC-PAT-001).');
    await page.getByPlaceholder('Write a message').press('Enter');
    await expect(page.locator('.bubble').filter({ hasText: 'TC-ACC-PAT-001' })).toBeVisible();
  });
  await test.step('journal + mood tracking', async () => {
    await new JournalPage(page).write('Journal TC-ACC-PAT-001', 'Première semaine, un peu anxieux.');
    await page.goto('/app/check-in');
    await page.getByRole('button', { name: 'Record check-in' }).click();
  });
  await test.step('the session itself (patient joins)', async () => {
    await page.goto('/app/appointments');
    await expect(
      page.getByRole('button', { name: /Join/i }),
      'ANO-07: the patient app offers no way to join a session',
    ).toBeVisible();
  });
  void therapist;
  void browser;
});

test('TC-ACC-NF-001 Regulatory: no AI processing without consent; withdrawal erases what was derived', async ({ page }) => {
  const patient = await api.register('TC-ACC-NF-001', 'PATIENT');
  await new SignInPage(page).signIn(patient.email, patient.password);

  await test.step('Given no AI consent, the assistant is not available', async () => {
    const before = await api.call('POST', '/ai/ask', patient.token, { question: 'Bonjour', language: 'fr' });
    expect(before.status()).toBe(422);
  });

  await test.step('When the patient grants AI consent in their account', async () => {
    await page.goto('/account');
    const toggle = page.getByRole('switch', { name: 'AI features' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await api.ok('PUT', '/ai/settings', patient.token, { smartJournal: true, personalRag: true });
    await api.writeEntry(patient, 'TC-ACC-NF-001', 'Une entrée pour l’index.');
    await eventually('an insight row', async () => {
      const insights = await api.ok('GET', '/ai/journal/insights', patient.token);
      return insights.length ? true : undefined;
    });
  });

  await test.step('Then withdrawing it erases the derived data and closes the assistant', async () => {
    await page.goto('/account');
    const toggle = page.getByRole('switch', { name: 'AI features' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await eventually('the insights to be purged', async () => {
      const insights = await api.call('GET', '/ai/journal/insights', patient.token);
      if (insights.status() !== 200) return true;
      return (await insights.json()).length === 0 ? true : undefined;
    });
    const after = await api.call('POST', '/ai/ask', patient.token, { question: 'Bonjour', language: 'fr' });
    expect(after.status()).toBe(422);
  });
});

test('TC-ACC-NF-002 Regulatory: right to erasure', async ({ page }) => {
  const patient = await api.onboardedPatient('TC-ACC-NF-002');
  const therapist = await api.verifiedTherapist('TC-ACC-NF-002');
  await api.startCare(patient, therapist.userId);
  const conversation = await api.conversationOf(patient);
  await api.send(patient, conversation, 'Message avant effacement TC-ACC-NF-002');
  await api.writeEntry(patient, 'TC-ACC-NF-002', 'Entrée avant effacement.');

  await new SignInPage(page).signIn(patient.email, patient.password);
  const exported = await api.ok('GET', '/me/export', patient.token);
  expect(JSON.stringify(exported)).toContain('Entrée avant effacement.');
  await page.goto('/account');
  await page.getByRole('button', { name: 'Erase account' }).click();
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await expect(page.getByText('Account erased.')).toBeVisible();

  expect((await api.call('GET', '/me', patient.token)).status()).toBe(401);
  expect((await api.call('POST', '/auth/login', undefined, { email: patient.email, password: patient.password })).status()).toBe(401);
  const therapistView = await api.ok('GET', `/conversations/${conversation}/messages`, therapist.token);
  expect(JSON.stringify(therapistView)).not.toContain('Message avant effacement TC-ACC-NF-002');
});

test('TC-ACC-NF-003 Regulatory: records are reachable only by the patient, their therapist, or a moderation case', async ({ page }) => {
  const owner = await api.onboardedPatient('TC-ACC-NF-003');
  const stranger = await api.onboardedPatient('TC-ACC-NF-003');
  const outsider = await api.verifiedTherapist('TC-ACC-NF-003');
  const entry = await api.writeEntry(owner, 'TC-ACC-NF-003', 'Entrée privée.');
  const admin = await api.admin();

  expect((await api.call('GET', `/journal/entries/${entry}`, stranger.token)).status()).toBe(404);
  expect((await api.call('GET', `/workspace/patients/${owner.userId}`, outsider.token)).status()).toBeGreaterThanOrEqual(403);
  expect((await api.call('GET', `/journal/entries/${entry}`, admin)).status()).toBeGreaterThanOrEqual(403);

  await new SignInPage(page).signIn(outsider.email, outsider.password);
  await page.goto(`/therapist/patients/${owner.userId}`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Entrée privée.')).toHaveCount(0);
});

test('TC-ACC-NF-006 Regulatory: a private note appears nowhere on the patient side', async ({ page }) => {
  const patient = await api.onboardedPatient('TC-ACC-NF-006');
  const therapist = await api.verifiedTherapist('TC-ACC-NF-006');
  await api.startCare(patient, therapist.userId);
  const marker = `marqueur-note-TC-ACC-NF-006-${Date.now()}`;
  await api.ok('POST', `/clinical/patients/${patient.userId}/notes`, therapist.token, { content: marker });

  await new SignInPage(page).signIn(patient.email, patient.password);
  for (const path of ['/app', '/app/care', '/app/journal', '/app/messages', '/app/appointments', '/app/assistant', '/account']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(marker)).toHaveCount(0);
  }
  const exported = await api.ok('GET', '/me/export', patient.token);
  expect(JSON.stringify(exported)).not.toContain(marker);
});

test('TC-ACC-NF-008 Operational: an unavailable AI is announced, everything else keeps working', async ({ page }) => {
  test.skip(await modelAvailable(), 'Needs a failing provider: run with an invalid THERAPLY_OLLAMA_API_KEY');
  const patient = await api.onboardedPatient('TC-ACC-NF-008');
  const therapist = await api.verifiedTherapist('TC-ACC-NF-008');
  await api.startCare(patient, therapist.userId);
  await api.consent(patient, 'AI_PROCESSING');
  await api.ok('PUT', '/ai/settings', patient.token, { personalRag: true });

  await new SignInPage(page).signIn(patient.email, patient.password);
  await page.goto('/app/assistant');
  await page.getByPlaceholder('What would you like to look back on?').fill('Qu’est-ce qui m’a aidé ?');
  await page.getByPlaceholder('What would you like to look back on?').press('Control+Enter');
  await expect(page.getByText(/resources|help|ressources|unavailable|not able/i).first()).toBeVisible();

  await new JournalPage(page).write('TC-ACC-NF-008', 'Le journal fonctionne sans IA.');
  await page.goto('/app/messages');
  await page.getByPlaceholder('Write a message').fill('La messagerie fonctionne (TC-ACC-NF-008).');
  await page.getByPlaceholder('Write a message').press('Enter');
  await expect(page.locator('.bubble').filter({ hasText: 'TC-ACC-NF-008' })).toBeVisible();
  await new AppointmentsPage(page).bookFirstSlot();
});
