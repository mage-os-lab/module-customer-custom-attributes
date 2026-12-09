import {
    accountOptionOf, accountValues, benchCommand, createWebsiteCustomer, expect, loginOn, setAccountValues, test, uniqueEmail,
} from './helpers';
import { LUMA, LUMA_WEBSITE_ID, requireLuma } from './luma';

/**
 * LUM1, LUM2, LUM3: the account forms of the Luma theme (registration, Account Information, Add/Edit Address, address book).
 * The same fields and rules as the Hyvä forms (CUS12, CUS8, DSP8), on the Luma website (store code uk, Luma theme).
 * LUM4: the Hyvä pages show every field once although the Luma layouts exist too.
 */
requireLuma();
test.use({ baseURL: LUMA || undefined });

// e2e_c_req and e2e_c_rmulti are required but only in the checkout forms: core then refuses every registration (like CUS12).
const CHECKOUT_ONLY = ['e2e_c_req', 'e2e_c_rmulti'];
test.beforeEach(() => {
    for (const code of CHECKOUT_ONLY) benchCommand('E2E_FIXTURE_CMD', ['set-attribute', code, 'required=0', 'forms=mageos_hyva_checkout,adminhtml_checkout']);
});
test.afterEach(() => {
    for (const code of CHECKOUT_ONLY) benchCommand('E2E_FIXTURE_CMD', ['set-attribute', code, 'required=1', 'forms=mageos_hyva_checkout,adminhtml_checkout']);
});

test('LUM1: the registration form shows the customer attributes, applies the rules and saves the values', { tag: ['@LUM1', '@LUM'] }, async ({ page }) => {
    test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');
    const email = uniqueEmail('lumreg');
    await page.goto('/customer/account/create/');
    const form = page.locator('form[action*="createpost"]');
    await form.locator('[name="firstname"]').fill('Luma');
    await form.locator('[name="lastname"]').fill('Registration');
    await form.locator('[name="email"]').fill(email);
    const password = process.env.E2E_CUSTOMER_PASSWORD as string;
    await form.locator('[name="password"]').fill(password);
    await form.locator('[name="password_confirmation"]').fill(password);
    await form.locator('[name="e2e_c_areq"]').fill('registered required');

    // every field once, radio and checkbox groups, rule targets hidden
    await expect(form.locator('[name="e2e_c_areq"]')).toHaveCount(1);
    await expect(accountOptionOf(page, 'e2e_c_sel', 'radio', 'Gold')).toBeVisible();
    await expect(accountOptionOf(page, 'e2e_c_multi', 'checkbox', 'Opt 1')).not.toBeChecked();
    const dependent = page.locator('[name="e2e_c_dep"]');
    const requiredDependent = page.locator('[name="e2e_c_rdep"]');
    await expect(dependent).toBeHidden();
    await expect(requiredDependent).toBeHidden();

    // Gold shows the dependent; Silver hides it (and empties it) and shows the required one
    await accountOptionOf(page, 'e2e_c_sel', 'radio', 'Gold').check();
    await expect(dependent).toBeVisible();
    await dependent.fill('typed under gold');
    await accountOptionOf(page, 'e2e_c_sel', 'radio', 'Silver').check();
    await expect(dependent).toBeHidden();
    await expect(dependent).toBeDisabled();
    await expect(requiredDependent).toBeVisible();
    await accountOptionOf(page, 'e2e_c_sel', 'radio', 'Gold').check();
    await dependent.fill('gold dependent');
    await accountOptionOf(page, 'e2e_c_multi', 'checkbox', 'Opt 1').check();
    await accountOptionOf(page, 'e2e_c_multi', 'checkbox', 'Opt 3').check();
    await form.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/customer\/account\/?$/, { timeout: 30_000 });

    const saved = accountValues(email).customer_attributes;
    expect(saved.e2e_c_sel).toMatch(/^\d+$/);
    expect(saved.e2e_c_dep).toBe('gold dependent');
    expect(saved.e2e_c_multi).toMatch(/^\d+,\d+$/);
    expect(saved.e2e_c_areq).toBe('registered required');
    expect(saved.e2e_c_rdep ?? '').toBe('');
});

test('LUM2: Account Information shows the saved values and the rules follow the chosen option', { tag: ['@LUM2', '@LUM'] }, async ({ page }) => {
    test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');
    const email = uniqueEmail('lumedit');
    createWebsiteCustomer(email, LUMA_WEBSITE_ID);
    setAccountValues(email, { e2e_c_sel: 'Gold', e2e_c_dep: 'saved gold text', e2e_c_text: 'saved text' });
    await loginOn(page, LUMA, email);
    await page.goto('/customer/account/edit/');
    const form = page.locator('form#form-validate');

    await expect(form.locator('[name="e2e_c_text"]')).toHaveValue('saved text');
    await expect(accountOptionOf(page, 'e2e_c_sel', 'radio', 'Gold')).toBeChecked();
    await expect(form.locator('[name="e2e_c_dep"]')).toBeVisible();
    await expect(form.locator('[name="e2e_c_dep"]')).toHaveValue('saved gold text');
    await expect(form.locator('[name="e2e_c_rdep"]')).toBeHidden();

    await accountOptionOf(page, 'e2e_c_sel', 'radio', 'Silver').check();
    await expect(form.locator('[name="e2e_c_dep"]')).toBeDisabled();
    await expect(form.locator('[name="e2e_c_rdep"]')).toBeVisible();
    await form.locator('[name="e2e_c_rdep"]').fill('silver required');
    await form.locator('[name="e2e_c_text"]').fill('changed text');
    await form.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/customer\/account\/?$/, { timeout: 30_000 });

    const saved = accountValues(email).customer_attributes;
    expect(saved.e2e_c_text).toBe('changed text');
    expect(saved.e2e_c_rdep).toBe('silver required');
});

test('LUM3: the address form has the address attributes, applies nested rules, saves them and the address book shows them', { tag: ['@LUM3', '@DEP20', '@LUM'] }, async ({ page }) => {
    test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');
    const email = uniqueEmail('lumaddr');
    createWebsiteCustomer(email, LUMA_WEBSITE_ID);
    await loginOn(page, LUMA, email);
    await page.goto('/customer/address/new/');
    const form = page.locator('form#form-validate');
    const field = (code: string) => form.locator(`[name="${code}"]`).first();

    await form.locator('[name="firstname"]').fill('Luma');
    await form.locator('[name="lastname"]').fill('Address');
    await form.locator('[name="telephone"]').fill('02075550100');
    await form.locator('#street_1').fill('1 High Street');
    await form.locator('[name="city"]').fill('London');
    await form.locator('[name="postcode"]').fill('SW1A 1AA');
    // the fields are before the buttons and the nested chain follows its rules: root On -> middle -> leaf
    await expect(field('e2e_a_text')).toBeVisible();
    await expect(field('e2e_a_text')).toHaveCount(1);
    await expect(field('e2e_a_nsel')).toBeHidden();
    await expect(field('e2e_a_ndep')).toBeHidden();
    await field('e2e_a_nroot').selectOption({ label: 'On' });
    await expect(field('e2e_a_nsel')).toBeVisible();
    await expect(field('e2e_a_ndep')).toBeHidden();
    await field('e2e_a_nsel').selectOption({ label: 'Yes' });
    await expect(field('e2e_a_ndep')).toBeVisible();
    await field('e2e_a_ndep').fill('leaf value');
    await field('e2e_a_nroot').selectOption({ label: 'Off' });
    await expect(field('e2e_a_nsel')).toBeHidden();
    await expect(field('e2e_a_ndep')).toBeHidden();
    // On again: the middle field is back (the account forms only disable a hidden field, they keep its value like the Hyvä forms)
    await field('e2e_a_nroot').selectOption({ label: 'On' });
    await expect(field('e2e_a_nsel')).toBeVisible();
    await field('e2e_a_nsel').selectOption({ label: 'Yes' });
    await expect(field('e2e_a_ndep')).toBeVisible();
    await field('e2e_a_ndep').fill('leaf again');

    await field('e2e_a_req').fill('required address value');
    await field('e2e_a_text').fill('address text');
    await form.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/customer\/address(\/index)?\/?$/, { timeout: 30_000 });

    const saved = Object.values(accountValues(email).addresses)[0];
    expect(saved).toMatchObject({ e2e_a_text: 'address text', e2e_a_req: 'required address value', e2e_a_ndep: 'leaf again' });
    // the address book card: "Label: value", never "Label: 0" for a dropdown that was hidden
    const book = await page.locator('body').innerText();
    expect(book).toContain('E2E Address Text: address text');
    expect(book).not.toMatch(/E2E Address [A-Za-z ]+: 0\b/);
});

test.describe('LUM4: the Hyvä theme with the Luma layouts present', () => {
    test.use({ baseURL: process.env.E2E_BASE_URL });
    test.beforeEach(() => {
        test.skip(!process.env.E2E_BASE_URL, 'E2E_BASE_URL is not set');
    });

    test('registration and the address form of the Hyvä theme print every field once, without Luma script', { tag: ['@LUM4', '@LUM'] }, async ({ page }) => {
        const email = uniqueEmail('lumhyva');
        await page.goto('/customer/account/create/');
        for (const code of ['e2e_c_areq', 'e2e_c_sel', 'e2e_c_text']) {
            await expect(page.locator(`[name="${code}"]`).first()).toBeVisible();
            expect(await page.locator(`[name="${code}"]`).count(), `${code} once`).toBe(code === 'e2e_c_sel' ? 3 : 1);
        }
        expect(await page.locator('script[src*="requirejs"], script[data-requiremodule]').count(), 'no RequireJS on a Hyvä page').toBe(0);

        createWebsiteCustomer(email, 1);
        await loginOn(page, '', email);
        await page.goto('/customer/address/new/');
        for (const code of ['e2e_a_text', 'e2e_a_req', 'e2e_a_nroot']) {
            expect(await page.locator(`[name="${code}"]`).count(), `${code} once`).toBe(1);
        }
        expect(await page.locator('script[src*="requirejs"], script[data-requiremodule]').count(), 'no RequireJS on a Hyvä page').toBe(0);
    });
});
