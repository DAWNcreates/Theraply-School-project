import { expect, test } from '@playwright/test';
import { Api, eventually, PASSWORD } from '../lib/api';
import {
  AppointmentsPage,
  CarePage,
  ConversationPage,
  CreateAccountPage,
  JournalPage,
  OnboardingPage,
  SignInPage,
} from '../pages/pages';

let api: Api;
test.beforeAll(async () => {
  api = await Api.create();
});
test.afterAll(async () => {
  await api.resetClock();
  await api.dispose();
});

test('TC-E2E-PAT-001 Patient journey: sign-up, onboarding, matching, booking @smoke', async ({ page }) => {
  await test.step('Given a verified therapist with free slots', async () => {
    await api.verifiedTherapist('TC-E2E-PAT-001');
  });

  const email = Api.email('TC-E2E-PAT-001');
  await test.step('When a visitor creates an account and completes onboarding', async () => {
    await new CreateAccountPage(page).createPatient(email, PASSWORD);
    await new OnboardingPage(page).complete();
  });

  const care = new CarePage(page);
  await test.step('When they ask for matches and choose the first therapist', async () => {
    await care.findMatches();
    await expect(page.getByText(/clinical (judgment|assessment)|évaluation clinique|jugement clinique/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Why this match?' }).first()).toBeVisible();
    await care.chooseFirst();
  });

  await test.step('When they book the first available slot', async () => {
    await new AppointmentsPage(page).bookFirstSlot();
  });

  await test.step('Then the appointment is listed', async () => {
    const patient = await api.login(email, PASSWORD);
    const appointments = await api.ok('GET', '/appointments', patient.token);
    const list = Array.isArray(appointments) ? appointments : appointments.content;
    expect(list.length).toBeGreaterThan(0);
    await expect(page.getByText(/Confirmed|Requested/i).first()).toBeVisible();
  });
});

test('TC-E2E-PAT-002 Patient journey: session, journal, mood, sharing', async ({ page }) => {
  const patient = await api.onboardedPatient('TC-E2E-PAT-002');
  const therapist = await api.verifiedTherapist('TC-E2E-PAT-002');
  await api.startCare(patient, therapist.userId);
  const startsAt = await api.firstSlot(patient, therapist.userId, 3);
  await api.book(patient, therapist.userId, startsAt);
  const minutesUntil = Math.floor((Date.parse(startsAt) - Date.now()) / 60_000) - 10;
  await api.advanceClock(`PT${minutesUntil}M`);

  await page.clock.install({ time: await api.serverNow() });
  await new SignInPage(page).signIn(patient.email, patient.password);

  await test.step('When the patient joins the session from the app', async () => {
    await page.goto('/app/appointments');
    await expect(
      page.getByRole('button', { name: /Join/i }),
      'ANO-07: the patient app offers no way to join a session',
    ).toBeVisible();
  });

  await test.step('And writes a journal entry, records a check-in and shares the entry', async () => {
    const journal = new JournalPage(page);
    await journal.write('Après la séance TC-E2E-PAT-002', 'Une séance utile.');
    await journal.share('Après la séance TC-E2E-PAT-002');
    await page.goto('/app/check-in');
    await page.getByRole('button', { name: 'Record check-in' }).click();
  });

  await test.step('Then the therapist sees the shared entry', async () => {
    const shared = await api.ok('GET', `/journal/patients/${patient.userId}/shared`, therapist.token);
    const items = Array.isArray(shared) ? shared : shared.content;
    expect(JSON.stringify(items)).toContain('TC-E2E-PAT-002');
  });
});

test('TC-E2E-PAT-003 Patient journey: worksheet submitted, question to the AI', async ({ page }) => {
  const patient = await api.onboardedPatient('TC-E2E-PAT-003');
  const therapist = await api.verifiedTherapist('TC-E2E-PAT-003');
  await api.startCare(patient, therapist.userId, ['INTAKE', 'WORKSHEETS']);
  const templates = await api.ok('GET', '/worksheets/templates', therapist.token);
  const list = Array.isArray(templates) ? templates : templates.content;
  test.skip(!list?.length, 'BLOCKED: the worksheet template library is empty (PROGRESS.md: CBT template not seeded)');
  await api.ok('POST', '/worksheets/assignments', therapist.token, {
    patientId: patient.userId,
    templateId: list[0].templateId,
  });

  await new SignInPage(page).signIn(patient.email, patient.password);
  await page.goto('/app/worksheets');
  await page.getByRole('button', { name: /Start|Open/ }).first().click();
  await page.getByRole('button', { name: 'Send to my therapist' }).click();
  await expect(page.getByText(/Submitted/i).first()).toBeVisible();

  await test.step('When the patient asks the AI about their own entries', async () => {
    await api.consent(patient, 'AI_PROCESSING');
    await api.ok('PUT', '/ai/settings', patient.token, { personalRag: true });
    await api.writeEntry(patient, 'Sommeil TC-E2E-PAT-003', 'La marche du soir m’a aidé à dormir.');
    const probe = await api.ok('POST', '/ai/ask', patient.token, { question: 'Bonjour', language: 'fr' });
    test.skip(probe.blocked === true, 'BLOCKED: the language model is unavailable (Ollama Cloud refuses the key)');
    await page.goto('/app/assistant');
    const box = page.getByPlaceholder('What would you like to look back on?');
    await box.fill('Qu’est-ce qui m’a aidé à dormir ?');
    await box.press('Enter'); // the composer sends on Enter (Shift+Enter for a new line)
    await expect(page.getByText('Sommeil TC-E2E-PAT-003').first()).toBeVisible({ timeout: 60_000 });
  });
});

test('TC-E2E-PAT-004 Real-time messaging between two browsers', async ({ browser }) => {
  const patient = await api.onboardedPatient('TC-E2E-PAT-004');
  const therapist = await api.verifiedTherapist('TC-E2E-PAT-004');
  await api.startCare(patient, therapist.userId);
  await api.conversationOf(patient);

  const patientContext = await browser.newContext();
  const therapistContext = await browser.newContext();
  const patientPage = await patientContext.newPage();
  const therapistPage = await therapistContext.newPage();
  try {
    await new SignInPage(patientPage).signIn(patient.email, patient.password);
    await new SignInPage(therapistPage).signIn(therapist.email, therapist.password);
    const conversation = await api.conversationOf(therapist);
    const patientChat = new ConversationPage(patientPage);
    const therapistChat = new ConversationPage(therapistPage);
    await patientChat.open('/app/messages');
    await therapistChat.open('/therapist/messages');
    void conversation;

    const text = `Bonjour TC-E2E-PAT-004 ${Date.now()}`;
    await patientChat.send(text);
    await expect(therapistChat.message(text)).toBeVisible({ timeout: 5_000 });
  } finally {
    await patientContext.close();
    await therapistContext.close();
  }
});

void eventually;
