import {
    accountOptionOf, benchCommand, expect, loginOn, test, uniqueEmail,
} from './helpers';
import { fillLumaShipping, LUMA, lumaField, openLumaCheckout, requireLuma, setLumaConfig, SHIPPING } from './luma';

/**
 * LUM16 (was "item 7"): the Luma pages with the Content Security Policy enforced, not only reported: the module's inline script of the
 * account forms (printed through core's secure renderer) and the checkout script still run. The test helper also fails a test on any
 * CSP violation in the console, enforced or report-only.
 * LUM17 (was "item 8"): the Hyvä and the Luma website are separate websites, so one e-mail can have an account on each with its own
 * values; neither site shows the other's values.
 */
requireLuma();
test.use({ baseURL: LUMA || undefined });

const CSP_PAGES = ['customer_account_create', 'customer_account_edit', 'customer_address_form', 'checkout_index_index'];

const CHECKOUT_ONLY = ['e2e_c_req', 'e2e_c_rmulti'];
test.beforeEach(() => {
    for (const code of CHECKOUT_ONLY) benchCommand('E2E_FIXTURE_CMD', ['set-attribute', code, 'required=0', 'forms=mageos_hyva_checkout,adminhtml_checkout']);
});
test.afterEach(() => {
    for (const code of CHECKOUT_ONLY) benchCommand('E2E_FIXTURE_CMD', ['set-attribute', code, 'required=1', 'forms=mageos_hyva_checkout,adminhtml_checkout']);
});

test.describe('LUM16: the Content Security Policy is enforced', () => {
    test.beforeEach(() => {
        setLumaConfig('csp/mode/storefront/report_only', '0');
        for (const page of CSP_PAGES) setLumaConfig(`csp/mode/storefront_${page}/report_only`, '0');
    });
    test.afterEach(() => {
        setLumaConfig('csp/mode/storefront/report_only', '-');
        for (const page of CSP_PAGES) setLumaConfig(`csp/mode/storefront_${page}/report_only`, '-');
    });

    test('the account forms and the checkout still apply the rules', { tag: ['@LUM16', '@LUM'] }, async ({ page }) => {
        test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');
        // registration: the inline script of the account forms
        const response = await page.goto('/customer/account/create/');
        const headers = response?.headers() ?? {};
        expect(headers['content-security-policy'], 'the policy is enforced, not report-only').toBeTruthy();
        const dependent = page.locator('[name="e2e_c_dep"]');
        await expect(dependent).toBeHidden();
        await accountOptionOf(page, 'e2e_c_sel', 'radio', 'Gold').check();
        await expect(dependent).toBeVisible();
        await accountOptionOf(page, 'e2e_c_sel', 'radio', 'Silver').check();
        await expect(dependent).toBeHidden();

        // the address form of the account
        const email = uniqueEmail('lumcsp');
        benchCommand('E2E_FIXTURE_CMD', ['create-customer', email, '4']);
        await loginOn(page, LUMA, email);
        await page.goto('/customer/address/new/');
        const form = page.locator('form#form-validate');
        await expect(form.locator('[name="e2e_a_nsel"]').first()).toBeHidden();
        await form.locator('[name="e2e_a_nroot"]').first().selectOption({ label: 'On' });
        await expect(form.locator('[name="e2e_a_nsel"]').first()).toBeVisible();

        // the checkout: the RequireJS module of the module and its templates
        await openLumaCheckout(page, false);
        await expect(page.locator(SHIPPING)).toBeVisible();
        await fillLumaShipping(page);
        await expect(lumaField(page, SHIPPING, 'e2e_a_nsel')).toBeHidden();
        await lumaField(page, SHIPPING, 'e2e_a_nroot').selectOption({ label: 'On' });
        await expect(lumaField(page, SHIPPING, 'e2e_a_nsel')).toBeVisible();
    });
});

test('LUM17: one e-mail has an account on the Hyvä website and on the Luma website, each with its own values', { tag: ['@LUM17', '@LUM'] }, async ({ page, browser }) => {
    test.skip(!process.env.E2E_CUSTOMER_PASSWORD || !process.env.E2E_BASE_URL, 'E2E_CUSTOMER_PASSWORD or E2E_BASE_URL is not set');
    const hyva = (process.env.E2E_BASE_URL as string).replace(/\/+$/, '');
    const email = uniqueEmail('lumboth');
    const password = process.env.E2E_CUSTOMER_PASSWORD as string;

    const register = async (target: import('@playwright/test').Page, origin: string, text: string) => {
        await target.goto(`${origin}/customer/account/create/`);
        const form = target.locator('form[action*="createpost"]');
        await form.locator('[name="firstname"]').fill('Both');
        await form.locator('[name="lastname"]').fill('Sites');
        await form.locator('[name="email"]').fill(email);
        await form.locator('[name="password"]').fill(password);
        await form.locator('[name="password_confirmation"]').fill(password);
        await form.locator('[name="e2e_c_areq"]').fill('required');
        await form.locator('[name="e2e_c_text"]').fill(text);
        await form.locator('button[type="submit"]').click();
        await expect(target).toHaveURL(/customer\/account\/?$/, { timeout: 30_000 });
    };

    await register(page, LUMA, 'luma text');
    const hyvaContext = await browser.newContext({ ignoreHTTPSErrors: true });
    const hyvaPage = await hyvaContext.newPage();
    await register(hyvaPage, hyva, 'hyva text');

    // each site shows its own account's value
    await page.goto(`${LUMA}/customer/account/edit/`);
    await expect(page.locator('form#form-validate [name="e2e_c_text"]')).toHaveValue('luma text');
    await hyvaPage.goto(`${hyva}/customer/account/edit/`);
    await expect(hyvaPage.locator('[name="e2e_c_text"]').first()).toHaveValue('hyva text');
    await hyvaContext.close();
});
