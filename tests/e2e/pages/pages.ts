import { expect, Locator, Page } from '@playwright/test';

/**
 * Page objects. Locators use accessible roles and labels first (the form fields wrap their inputs
 * in <label>, chips are buttons with aria-pressed); a data-testid is used only where the visible
 * text is not unique.
 */
export class SignInPage {
  constructor(private readonly page: Page) {}

  async open() {
    await this.page.goto('/sign-in');
  }

  async signIn(email: string, password: string) {
    await this.open();
    await this.page.getByLabel('Email').fill(email);
    await this.page.getByLabel('Password').fill(password);
    await this.page.getByRole('button', { name: 'Sign in' }).click();
    await expect(this.page).not.toHaveURL(/sign-in/);
  }
}

export class CreateAccountPage {
  constructor(private readonly page: Page) {}

  async createPatient(email: string, password: string) {
    await this.page.goto('/create-account');
    await this.page.getByRole('button', { name: /For myself/ }).click();
    await this.page.getByLabel('Email').fill(email);
    await this.page.getByLabel(/Password/).fill(password);
    await this.page.getByLabel(/Date of birth/).fill('1995-05-05');
    await this.page.getByRole('checkbox').nth(0).check();
    await this.page.getByRole('checkbox').nth(1).check();
    await this.page.getByRole('button', { name: 'Create account' }).click();
    await expect(this.page).not.toHaveURL(/create-account/);
  }
}

export class OnboardingPage {
  constructor(private readonly page: Page) {}

  private next() {
    return this.page.getByRole('button', { name: /^(Continue|Finish)$/ });
  }

  async chip(name: RegExp | string) {
    await this.page.getByRole('button', { name, pressed: false }).first().click();
  }

  async complete() {
    await this.page.goto('/app/onboarding');
    // About you
    await this.page.getByLabel('Your age range').selectOption({ index: 2 });
    await this.next().click();
    // Concerns, goals
    await this.chip(/Anxiety/);
    await this.next().click();
    await this.chip(/anxiety/i);
    await this.next().click();
    // Therapist preferences
    await this.chip(/French|Français/);
    await this.chip(/CBT|Cognitive/);
    await this.next().click();
    // Session preferences
    await this.chip(/Video/);
    await this.next().click();
    // Anything else (optional), then finish
    await this.next().click();
    await expect(this.page).toHaveURL(/\/app\/care/);
  }
}

export class CarePage {
  constructor(private readonly page: Page) {}

  async findMatches() {
    await this.page.goto('/app/care');
    await this.page.getByRole('button', { name: /Find matches|Run again/ }).click();
    await expect(this.page.getByRole('button', { name: 'Choose' }).first()).toBeVisible();
  }

  recommendations(): Locator {
    return this.page.getByRole('button', { name: 'Choose' });
  }

  async chooseFirst() {
    await this.recommendations().first().click();
    await this.page.getByRole('button', { name: 'Start working together' }).click();
    // Success means a relationship exists: the therapist card offers to book and to message.
    await expect(
      this.page.getByRole('button', { name: 'Book a session' }),
      'ANO-10: choosing a therapist fails when the patient has not found the consent toggle',
    ).toBeVisible();
  }
}

export class AppointmentsPage {
  constructor(private readonly page: Page) {}

  async bookFirstSlot() {
    await this.page.goto('/app/appointments');
    await this.page.getByRole('button', { name: 'Book a session' }).first().click();
    const dialog = this.page.getByRole('dialog');
    await dialog.locator('.slot').first().click();
    await dialog.getByRole('button', { name: 'Book this time' }).click();
    await expect(dialog).toBeHidden();
  }
}

export class JournalPage {
  constructor(private readonly page: Page) {}

  async write(title: string, body: string) {
    await this.page.goto('/app/journal');
    await this.page.getByRole('button', { name: /New entry|Write your first entry/ }).first().click();
    await this.page.getByLabel('Title').fill(title);
    await this.page.getByLabel("What's on your mind?").fill(body);
    await this.page.getByRole('button', { name: 'Save entry' }).click();
    await expect(this.page.getByText(title)).toBeVisible();
  }

  async share(title: string) {
    const entry = this.page.locator('article, .entry, app-card').filter({ hasText: title }).first();
    await entry.getByRole('button', { name: 'Share with my therapist' }).click();
    await expect(entry.getByRole('button', { name: 'Stop sharing' })).toBeVisible();
  }
}

export class ConversationPage {
  constructor(private readonly page: Page) {}

  async open(path: string) {
    await this.page.goto(path);
  }

  async send(text: string) {
    await this.page.getByPlaceholder('Write a message').fill(text);
    await this.page.getByPlaceholder('Write a message').press('Enter');
  }

  message(text: string): Locator {
    return this.page.locator('.bubble').filter({ hasText: text });
  }
}
