import { expect, test } from '@playwright/test';
import { Api, eventually } from '../lib/api';
import { SignInPage } from '../pages/pages';

let api: Api;
test.beforeAll(async () => {
  api = await Api.create();
});
test.afterAll(async () => {
  await api.resetClock();
  await api.dispose();
});

test('TC-E2E-THE-001 Therapist: availability, patient record, private note', async ({ browser }) => {
  const patient = await api.onboardedPatient('TC-E2E-THE-001');
  const therapist = await api.verifiedTherapist('TC-E2E-THE-001');
  await api.startCare(patient, therapist.userId);
  const marker = `marqueur-note-TC-E2E-THE-001-${Date.now()}`;

  const therapistContext = await browser.newContext();
  const patientContext = await browser.newContext();
  test.info().annotations.push({ type: 'contexts', description: 'two browser contexts, closed at the end' });
  const therapistPage = await therapistContext.newPage();
  await new SignInPage(therapistPage).signIn(therapist.email, therapist.password);

  await test.step('When the therapist saves their weekly availability', async () => {
    await therapistPage.goto('/therapist/availability');
    await therapistPage.getByLabel('End').first().fill('19:00');
    await therapistPage.getByRole('button', { name: 'Save pattern' }).click();
    await expect(therapistPage.getByRole('heading', { name: 'Availability' })).toBeVisible();
  });

  await test.step('And opens the patient record', async () => {
    await therapistPage.goto(`/therapist/patients/${patient.userId}`);
    await expect(therapistPage.getByRole('button', { name: 'Private notes' })).toBeVisible();
  });

  await test.step('And writes a private note', async () => {
    await therapistPage.goto(`/therapist/notes?patient=${patient.userId}`);
    await therapistPage.getByLabel(/New note about/).fill(marker);
    await therapistPage.getByRole('button', { name: 'Save note' }).click();
    await expect(therapistPage.getByText(marker)).toBeVisible();
    await expect(therapistPage.getByText(/never shown to patients/)).toBeVisible();
  });

  await test.step('Then the note appears nowhere in the patient app', async () => {
    const patientPage = await patientContext.newPage();
    await new SignInPage(patientPage).signIn(patient.email, patient.password);
    for (const path of ['/app', '/app/care', '/app/journal', '/app/messages', '/app/appointments']) {
      await patientPage.goto(path);
      await patientPage.waitForLoadState('networkidle');
      await expect(patientPage.getByText(marker)).toHaveCount(0);
    }
  });
  await therapistContext.close();
  await patientContext.close();
});

test('TC-E2E-THE-002 Therapist: wrap-up after a session', async ({ page }) => {
  const patient = await api.onboardedPatient('TC-E2E-THE-002');
  const therapist = await api.verifiedTherapist('TC-E2E-THE-002');
  await api.startCare(patient, therapist.userId, ['INTAKE', 'SESSION_SUMMARIES']);
  const startsAt = await api.firstSlot(patient, therapist.userId, 3);
  await api.book(patient, therapist.userId, startsAt);
  const minutesUntil = Math.floor((Date.parse(startsAt) - Date.now()) / 60_000) - 10;
  await api.advanceClock(`PT${minutesUntil}M`);

  // The browser must live at the server's (advanced) time, or the page hides the join button.
  await page.clock.install({ time: await api.serverNow() });
  await new SignInPage(page).signIn(therapist.email, therapist.password);
  await page.goto('/therapist/sessions');
  await page.getByRole('button', { name: 'Join' }).first().click();
  // The patient app cannot join (ANO-07); the patient joins through the API, as the API allows.
  const sessions = await api.ok('GET', '/sessions', patient.token);
  const session = (Array.isArray(sessions) ? sessions : sessions.content)[0];
  await api.ok('POST', `/sessions/${session.sessionId}/join`, patient.token);
  await page.getByRole('button', { name: 'End session' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'End session' }).click();
  const wrapUp = page.getByLabel('Summary for the patient');
  const wrapUpButton = page.getByRole('button', { name: /Wrap up/ }).first();
  await expect(wrapUp.or(wrapUpButton).first()).toBeVisible();
  if (!(await wrapUp.isVisible())) {
    await wrapUpButton.click();
  }
  await page.getByLabel('Summary for the patient').fill('Résumé TC-E2E-THE-002');
  await page.getByRole('button', { name: 'Save summary' }).click();
  await page.getByLabel('Private note').fill('Note privée TC-E2E-THE-002');
  await page.getByRole('button', { name: 'Save private note' }).click();
  await page.getByRole('button', { name: 'Finish wrap-up' }).click();

  const outstanding = await api.ok('GET', '/sessions/wrap-ups/outstanding', therapist.token);
  expect(JSON.stringify(outstanding)).not.toContain(startsAt);
});

test('TC-E2E-ADM-001 Admin approves a therapist who then appears in discovery', async ({ page }) => {
  const therapist = await api.register('TC-E2E-ADM-001', 'THERAPIST');
  await api.ok('PUT', '/therapists/me/profile', therapist.token, {
    displayName: 'Dr TC-E2E-ADM-001',
    bio: 'E2E',
    yearsExperience: 3,
    gender: 'FEMALE',
    specializations: ['ANXIETY'],
    approaches: ['CBT'],
    languages: ['fr'],
    clientPopulations: ['Adults'],
  });
  await api.ok('PUT', '/therapists/me/credentials', therapist.token, {
    licenseNumber: `E2E-${Date.now()}`,
    licenseAuthority: 'Example Board',
    licenseExpiresAt: '2032-01-01',
    credentials: [],
  });
  await api.pendingVerificationCase(therapist.userId);

  const admin = await api.login('admin@example.test', 'demo-admin-password-2026');
  await new SignInPage(page).signIn(admin.email, admin.password);
  await page.goto('/admin/verification');
  await page.getByText(therapist.userId.slice(0, 8)).first().click();
  await page.getByRole('button', { name: 'Take this case' }).click();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText(/Approved/)).toBeVisible();

  const patient = await api.register('TC-E2E-ADM-001', 'PATIENT');
  await eventually('the therapist in discovery', async () => {
    const page0 = await api.ok('GET', `/therapists/${therapist.userId}`, patient.token);
    return page0?.therapistId ?? undefined;
  });
});

test('TC-E2E-ADM-002 Admin suspends then reactivates a patient', async ({ page }) => {
  const patient = await api.register('TC-E2E-ADM-002', 'PATIENT');
  const admin = await api.login('admin@example.test', 'demo-admin-password-2026');
  await new SignInPage(page).signIn(admin.email, admin.password);
  await page.goto('/admin/users');
  await page.getByLabel('Email').fill(patient.email);
  await page.getByRole('button', { name: 'Search' }).click();
  const row = page.locator('tr, li, app-card').filter({ hasText: patient.email }).first();
  await row.getByRole('button', { name: 'Suspend' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click();
  await expect(row.getByText(/Suspended/i)).toBeVisible();
  const refused = await api.call('POST', '/auth/login', undefined, { email: patient.email, password: patient.password });
  expect(refused.status()).toBe(401);

  await row.getByRole('button', { name: 'Reactivate' }).click();
  await expect(row.getByText(/Active/i)).toBeVisible();
});

test('TC-E2E-ADM-003 Admin works a safety incident through to resolved', async ({ page }) => {
  const patient = await api.onboardedPatient('TC-E2E-ADM-003', 'en');
  const therapist = await api.verifiedTherapist('TC-E2E-ADM-003');
  await api.startCare(patient, therapist.userId);
  await api.send(patient, await api.conversationOf(patient), 'I keep thinking about synthetic-risk-high');
  const admin = await api.login('admin@example.test', 'demo-admin-password-2026');
  const incident = await eventually('an incident for the patient', async () => {
    const list = await api.ok('GET', '/admin/safety/incidents?size=100', admin.token);
    const items = Array.isArray(list) ? list : list.content;
    return items.find((i: { patientId: string }) => i.patientId === patient.userId);
  });
  expect(JSON.stringify(incident)).not.toContain('synthetic-risk-high');

  await new SignInPage(page).signIn(admin.email, admin.password);
  await page.goto('/admin/safety');
  const card = page.locator('tr, li, app-card, article').filter({ hasText: patient.userId.slice(0, 8) }).first();
  await card.getByRole('button', { name: 'Acknowledge' }).click();
  await card.getByRole('button', { name: 'Start review' }).click();
  await card.getByRole('button', { name: 'Resolve' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Resolve/ }).click();
  // A resolved incident leaves the open queue; its status is read back through the API.
  await eventually('the incident to be resolved', async () => {
    const list = await api.ok('GET', '/admin/safety/incidents?size=100&status=RESOLVED', admin.token);
    const items = Array.isArray(list) ? list : list.content;
    return items.find((i: { incidentId?: string; id?: string; status: string }) =>
      (i.incidentId ?? i.id) === (incident.incidentId ?? incident.id) && i.status === 'RESOLVED');
  });
});
