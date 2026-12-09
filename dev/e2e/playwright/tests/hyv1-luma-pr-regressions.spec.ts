import {
    accountOptionOf, attributeTab, benchCommand, createWebsiteCustomer, expect, loginOn, openAttribute, openCheckoutAsGuest, setAccountValues, test,
    uniqueEmail,
} from './helpers';

/**
 * HYV1 to HYV4: the Hyvä side with the Luma support in place. The Luma support (PR "Luma support") shares code with Hyvä: the required
 * flag helper and the backend validator plugin of hidden required attributes (every theme), the inline script of the account forms,
 * the group argument of the visibility config, the admin label of the checkout address form. These tests state what must stay as it
 * was on Hyvä: the pages are Hyvä-only (no RequireJS, no Luma block), hidden required attributes do not block a customer, a shown and
 * empty one does, and the admin still offers the form.
 */
const hyva = (process.env.E2E_BASE_URL || '').replace(/\/+$/, '');
test.skip(!hyva || !process.env.E2E_CUSTOMER_PASSWORD, 'E2E_BASE_URL or E2E_CUSTOMER_PASSWORD is not set');

const RequireJs = 'script[src*="requirejs"], script[data-requiremodule]';

test('HYV1: a Hyvä customer whose required attribute is hidden by a rule and empty can use the account and the checkout', { tag: ['@HYV1', '@HYV'] }, async ({ page }) => {
    const email = uniqueEmail('hyvhidden');
    createWebsiteCustomer(email, 1);
    // Gold hides the required dependents (e2e_c_rdep, e2e_c_rmulti): empty and not required for this customer
    setAccountValues(email, { e2e_c_sel: 'Gold' });
    benchCommand('E2E_FIXTURE_CMD', ['clear-customer-value', email, 'e2e_c_rdep', 'e2e_c_rmulti']);
    await loginOn(page, '', email);

    // the account form saves
    await page.goto('/customer/account/edit/');
    await expect(accountOptionOf(page, 'e2e_c_sel', 'radio', 'Gold')).toBeChecked();
    await expect(page.locator('[name="e2e_c_rdep"]')).toBeHidden();
    await page.locator('[name="firstname"]').fill('Renamed');
    await page.locator('form#form-validate button[type="submit"], form[action*="editPost"] button[type="submit"]').first().click();
    await expect(page).toHaveURL(/customer\/account\/?$/, { timeout: 30_000 });
    await expect(page.locator('body')).not.toContainText(/attribute value is empty|is a required value/i);

    // the Hyvä checkout opens
    await openCheckoutAsGuest(page);
    await expect(page.locator('[data-form="shipping"], [name="firstname"]').first()).toBeVisible({ timeout: 60_000 });
});

test('HYV1: when the rule shows the required attribute and it is empty, the Hyvä account form still asks for it', { tag: ['@HYV1', '@HYV'] }, async ({ page }) => {
    const email = uniqueEmail('hyvshown');
    createWebsiteCustomer(email, 1);
    setAccountValues(email, { e2e_c_sel: 'Gold' });
    benchCommand('E2E_FIXTURE_CMD', ['clear-customer-value', email, 'e2e_c_rdep', 'e2e_c_rmulti']);
    benchCommand('E2E_FIXTURE_CMD', ['set-customer-option', email, 'e2e_c_sel', 'Silver']);
    await loginOn(page, '', email);
    await page.goto('/customer/account/edit/');
    const required = page.locator('[name="e2e_c_rdep"]');
    await expect(required).toBeVisible();
    await expect(required).toBeEnabled();
    await page.locator('form[action*="editPost"] button[type="submit"]').first().click();
    await expect(page).toHaveURL(/customer\/account\/edit/);
    expect(await required.evaluate((element: HTMLInputElement) => element.validity.valueMissing)).toBe(true);
});

test('HYV2: the Hyvä pages are Hyvä only: every field once, no RequireJS, no Luma block', { tag: ['@HYV2', '@HYV'] }, async ({ page }) => {
    await page.goto('/customer/account/create/');
    expect(await page.locator(RequireJs).count(), 'registration').toBe(0);
    expect(await page.locator('[name="e2e_c_text"]').count(), 'registration field once').toBe(1);

    const email = uniqueEmail('hyvonce');
    createWebsiteCustomer(email, 1);
    await loginOn(page, '', email);
    for (const [path, code] of [['/customer/account/edit/', 'e2e_c_text'], ['/customer/address/new/', 'e2e_a_text']] as const) {
        await page.goto(path);
        expect(await page.locator(RequireJs).count(), path).toBe(0);
        expect(await page.locator(`[name="${code}"]`).count(), `${path} ${code} once`).toBe(1);
    }

    await openCheckoutAsGuest(page);
    await expect(page.locator('[data-form="shipping"][name="e2e_a_text"]').first()).toBeVisible({ timeout: 60_000 });
    expect(await page.locator('[data-form="shipping"][name="e2e_a_text"]').count(), 'checkout field once').toBe(1);
    expect(await page.locator(RequireJs).count(), 'checkout').toBe(0);
    expect(await page.locator('[name="custom_attributes[e2e_a_text]"]').count(), 'no Knockout field name on Hyvä').toBe(0);
});

test('HYV3: the visibility script of the Hyvä account forms still runs with the Hyvä CSP helper', { tag: ['@HYV3', '@HYV'] }, async ({ page }) => {
    await page.goto('/customer/account/create/');
    const dependent = page.locator('[name="e2e_c_dep"]');
    await expect(dependent).toBeHidden();
    await accountOptionOf(page, 'e2e_c_sel', 'radio', 'Gold').check();
    await expect(dependent).toBeVisible();
    await accountOptionOf(page, 'e2e_c_sel', 'radio', 'Silver').check();
    await expect(dependent).toBeHidden();
    // the helper of the test also fails on a CSP violation in the console: the inline script is registered, not blocked
});

test('HYV4: the admin offers the checkout address form on an address attribute', { tag: ['@HYV4', '@HYV'] }, async ({ adminPage: page }) => {
    await openAttribute(page, 'address', 'e2e_a_text');
    await attributeTab(page, 'Storefront Properties');
    await expect(page.locator('body')).toContainText(/Checkout Address Forms/);
});
