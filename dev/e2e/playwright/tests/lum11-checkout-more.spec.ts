import type { Page } from '@playwright/test';
import {
    benchCommand, createWebsiteCustomer, expect, loginOn, placedOrderSnapshot, quoteValues, test, uniqueEmail,
} from './helpers';
import {
    expectQuoteAddress, fillLumaShipping, LUMA, LUMA_WEBSITE_ID, lumaField, lumaNext, lumaPlaceOrder, openLumaCheckout, PRODUCT_SKU, requireLuma,
    setLumaConfig, SHIPPING,
} from './luma';

/**
 * More of the Luma checkout (core Knockout checkout, website uk):
 *   LUM5  the typed values come back after a reload (guest, and a customer who types a new address)
 *   LUM11 the server refuses an order the browser did not check (REST: a required value missing, an option that does not exist)
 *   LUM12 customer group restrictions (e2e_a_ws is for Wholesale only)
 *   LUM13 a field the rules hide is emptied, in the shipping and in the billing form
 *   LUM14 the billing form of a payment method that adds its own form (Stripe, not paid here)
 *   LUM15 the one billing form after the payment methods ("Display Billing Address On: Payment Page")
 */
requireLuma();
test.use({ baseURL: LUMA || undefined });

const quoteAddress = (kind: 'shipping' | 'billing') => (): Record<string, string> => (quoteValues('@latest').addresses ?? {})[kind] ?? {};
const ship = (page: Page, code: string) => lumaField(page, SHIPPING, code);

test('LUM5: the typed values come back after a reload (guest, before and after the shipping step)', { tag: ['@LUM5', '@LUM'] }, async ({ page }) => {
    await openLumaCheckout(page);
    await fillLumaShipping(page, { email: uniqueEmail('lumreload') });
    await ship(page, 'e2e_a_text').fill('reload text');
    await ship(page, 'e2e_a_text').press('Tab');
    await ship(page, 'e2e_a_nroot').selectOption({ label: 'On' });
    await ship(page, 'e2e_a_nsel').selectOption({ label: 'Yes' });
    await ship(page, 'e2e_a_multi').selectOption([{ label: 'Red' }, { label: 'Green' }]);
    // the draft is stored when a field loses focus
    await ship(page, 'e2e_a_multi').blur();
    await page.waitForTimeout(1000);
    // the form's draft survives a reload before the step is saved
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(ship(page, 'e2e_a_text')).toBeVisible({ timeout: 60_000 });
    await expect(ship(page, 'e2e_a_text')).toHaveValue('reload text');
    expect(await ship(page, 'e2e_a_multi').evaluate((select: HTMLSelectElement) => Array.from(select.selectedOptions).map((option) => option.label).sort())).toEqual(['Green', 'Red']);

    // and after the step: the quote holds the values and the form shows them again
    await lumaNext(page);
    await expectQuoteAddress(quoteAddress('shipping'), { e2e_a_text: 'reload text' });
    await page.goto(`${LUMA}/checkout/`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#checkout-step-shipping, .shipping-information').first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.shipping-information, #shipping-new-address-form').first()).toContainText(/reload text|E2E Address Text/);
    if (await ship(page, 'e2e_a_text').isVisible()) {
        await expect(ship(page, 'e2e_a_text')).toHaveValue('reload text');
    }
});

// After a reload the checkout restores the parents and the dependent fields field by field: js/checkout/visibility empties a hidden field
// only after the values have settled (it used to empty a dependent field before its restored parent was applied).
test('LUM5: a value typed in a dependent field is still there after a reload', { tag: ['@LUM5', '@LUM'] }, async ({ page }) => {
    await openLumaCheckout(page);
    await fillLumaShipping(page, { email: uniqueEmail('lumreloaddep') });
    await ship(page, 'e2e_a_nroot').selectOption({ label: 'On' });
    await ship(page, 'e2e_a_nsel').selectOption({ label: 'Yes' });
    await ship(page, 'e2e_a_ndep').fill('reload leaf');
    await ship(page, 'e2e_a_osel').selectOption({ label: 'Alpha' });
    await ship(page, 'e2e_a_odep').fill('reload odep');
    await ship(page, 'e2e_a_odep').blur();
    await page.waitForTimeout(1000);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(ship(page, 'e2e_a_text')).toBeVisible({ timeout: 60_000 });
    await expect(ship(page, 'e2e_a_ndep')).toHaveValue('reload leaf');
    await expect(ship(page, 'e2e_a_odep')).toHaveValue('reload odep');
});

test('LUM5: a logged-in customer without a saved address keeps the typed values after a reload', { tag: ['@LUM5', '@LUM'] }, async ({ page }) => {
    test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');
    const email = uniqueEmail('lumreloadcus');
    createWebsiteCustomer(email, LUMA_WEBSITE_ID);
    benchCommand('E2E_FIXTURE_CMD', ['drop-quotes', email]);
    await loginOn(page, LUMA, email);
    await openLumaCheckout(page, false);
    await expect(page.locator(SHIPPING)).toBeVisible();
    await fillLumaShipping(page);
    await ship(page, 'e2e_a_text').fill('customer reload');
    await ship(page, 'e2e_a_text').press('Tab');
    await ship(page, 'e2e_a_osel').selectOption({ label: 'Alpha' });
    await ship(page, 'e2e_a_osel').blur();
    await page.waitForTimeout(1000);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(ship(page, 'e2e_a_text')).toBeVisible({ timeout: 60_000 });
    await expect(ship(page, 'e2e_a_text')).toHaveValue('customer reload');
    await expect(ship(page, 'e2e_a_osel')).not.toHaveValue('');
});

test.describe('LUM11: the server refuses an order the browser did not check', () => {
    /** A guest cart of the Luma store with the shipping step done through the REST API; returns the cart id and the order call. */
    async function guestCart(request: import('@playwright/test').APIRequestContext, shippingAttributes: { attribute_code: string; value: string }[]) {
        const base = '/rest/uk/V1';
        const cartId = (await (await request.post(`${base}/guest-carts`)).json()) as string;
        const added = await request.post(`${base}/guest-carts/${cartId}/items`, { data: { cartItem: { quote_id: cartId, sku: PRODUCT_SKU, qty: 1 } } });
        expect(added.status(), await added.text()).toBe(200);
        const address = {
            firstname: 'Rest', lastname: 'Shopper', street: ['1 High Street'], city: 'London', postcode: 'SW1A 1AA', country_id: 'GB', region: '', region_id: 0,
            telephone: '02075550100', email: uniqueEmail('lumrest'), custom_attributes: shippingAttributes,
        };
        const saved = await request.post(`${base}/guest-carts/${cartId}/shipping-information`, {
            data: { addressInformation: { shipping_address: address, billing_address: address, shipping_carrier_code: 'flatrate', shipping_method_code: 'flatrate' } },
        });
        return { cartId, address, savedStatus: saved.status(), savedBody: await saved.text(), place: () => request.post(`${base}/guest-carts/${cartId}/payment-information`, { data: { email: address.email, paymentMethod: { method: 'checkmo' }, billing_address: address } }) };
    }

    test('a required value that is missing refuses the order with the module message', { tag: ['@LUM11', '@LUM'] }, async ({ request }) => {
        const cart = await guestCart(request, [{ attribute_code: 'e2e_a_text', value: 'rest text' }]);
        const placed = cart.savedStatus === 200 ? await cart.place() : undefined;
        const body = placed ? await placed.text() : cart.savedBody;
        expect(placed ? placed.status() : cart.savedStatus, body).toBeGreaterThanOrEqual(400);
        expect(body).toMatch(/E2E Address Required/i);
    });

    test('an option that does not exist refuses the order; with valid values the same calls place it', { tag: ['@LUM11', '@LUM'] }, async ({ request }) => {
        const bad = await guestCart(request, [{ attribute_code: 'e2e_a_req', value: 'x' }, { attribute_code: 'e2e_a_multi', value: '99999' }]);
        const badPlaced = bad.savedStatus === 200 ? await bad.place() : undefined;
        const badBody = badPlaced ? await badPlaced.text() : bad.savedBody;
        expect(badPlaced ? badPlaced.status() : bad.savedStatus, badBody).toBeGreaterThanOrEqual(400);
        expect(badBody).toMatch(/e2e_a_multi|E2E Address Multi|option/i);

        const good = await guestCart(request, [{ attribute_code: 'e2e_a_req', value: 'rest required' }, { attribute_code: 'e2e_a_text', value: 'rest text' }]);
        expect(good.savedStatus, good.savedBody).toBe(200);
        const placed = await good.place();
        expect(placed.status(), await placed.text()).toBe(200);
    });
});

test.describe('LUM12: customer groups', () => {
    const visibleFor = async (page: Page, email: string | null): Promise<boolean> => {
        if (email) {
            await loginOn(page, LUMA, email);
        }
        await openLumaCheckout(page, email === null);
        await expect(page.locator(SHIPPING)).toBeVisible();
        await expect(ship(page, 'e2e_a_text')).toBeVisible();
        return ship(page, 'e2e_a_ws').isVisible();
    };

    test('the wholesale-only field is hidden for a guest and a General customer and shown to a Wholesale customer', { tag: ['@LUM12', '@LUM'] }, async ({ page, browser }) => {
        test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');
        expect(await visibleFor(page, null), 'guest').toBe(false);

        const general = uniqueEmail('lumgeneral');
        createWebsiteCustomer(general, LUMA_WEBSITE_ID);
        const generalContext = await browser.newContext({ baseURL: LUMA, ignoreHTTPSErrors: true });
        expect(await visibleFor(await generalContext.newPage(), general), 'General customer').toBe(false);
        await generalContext.close();

        const wholesale = uniqueEmail('lumwholesale');
        createWebsiteCustomer(wholesale, LUMA_WEBSITE_ID);
        benchCommand('E2E_FIXTURE_CMD', ['set-customer-group', wholesale, '2']);
        const wholesaleContext = await browser.newContext({ baseURL: LUMA, ignoreHTTPSErrors: true });
        const wholesalePage = await wholesaleContext.newPage();
        expect(await visibleFor(wholesalePage, wholesale), 'Wholesale customer').toBe(true);
        // and a value typed there reaches the quote
        await fillLumaShipping(wholesalePage);
        await ship(wholesalePage, 'e2e_a_ws').fill('wholesale only');
        await lumaNext(wholesalePage);
        await expectQuoteAddress(() => (quoteValues(wholesale).addresses ?? {}).shipping ?? {}, { e2e_a_ws: 'wholesale only' });
        await wholesaleContext.close();
    });
});

test('LUM13: a field the rules hide is emptied; its value does not reach the quote (shipping and billing form)', { tag: ['@LUM13', '@LUM'] }, async ({ page }) => {
    await openLumaCheckout(page);
    await fillLumaShipping(page, { email: uniqueEmail('lumhidden') });
    // the nested chain filled, then broken at the root
    await ship(page, 'e2e_a_nroot').selectOption({ label: 'On' });
    await ship(page, 'e2e_a_nsel').selectOption({ label: 'Yes' });
    await ship(page, 'e2e_a_ndep').fill('typed leaf');
    await ship(page, 'e2e_a_nroot').selectOption({ label: 'Off' });
    await expect(ship(page, 'e2e_a_nsel')).toBeHidden();
    await expect(ship(page, 'e2e_a_ndep')).toBeHidden();
    // in the first seconds after the form appears the checkout empties what it hides a moment later (js/checkout/visibility waits until
    // the restored values have settled); later it does so at once
    await page.waitForTimeout(800);
    // back On: the middle field is empty again and the leaf stays hidden (the checkout empties what it hides)
    await ship(page, 'e2e_a_nroot').selectOption({ label: 'On' });
    await expect(ship(page, 'e2e_a_nsel')).toHaveValue('');
    await expect(ship(page, 'e2e_a_ndep')).toBeHidden();
    await ship(page, 'e2e_a_nroot').selectOption({ label: 'Off' });
    await lumaNext(page);
    await expectQuoteAddress(quoteAddress('shipping'), { e2e_a_req: 'required value' });
    const shipping = quoteAddress('shipping')();
    expect(shipping.e2e_a_nsel ?? '', 'the hidden middle field').toBe('');
    expect(shipping.e2e_a_ndep ?? '', 'the hidden leaf').toBe('');

    // the billing form does the same
    await page.locator('input[name="payment[method]"][value="checkmo"]').check();
    await page.locator('.payment-method._active input[name="billing-address-same-as-shipping"]').uncheck();
    const bill = (code: string) => lumaField(page, '.payment-method._active', code);
    const core = (name: string) => page.locator(`.payment-method._active [name="${name}"]`).first();
    await core('firstname').fill('Bill');
    await core('lastname').fill('Hidden');
    await core('street[0]').fill('2 Billing Road');
    await core('city').fill('Leeds');
    await core('postcode').fill('LS1 1AA');
    await core('telephone').fill('01132000000');
    await bill('e2e_a_req').fill('billing required');
    await bill('e2e_a_nroot').selectOption({ label: 'On' });
    await bill('e2e_a_nsel').selectOption({ label: 'Yes' });
    await bill('e2e_a_ndep').fill('billing typed leaf');
    await bill('e2e_a_nroot').selectOption({ label: 'Off' });
    await expect(bill('e2e_a_ndep')).toBeHidden();
    await page.locator('.payment-method._active button.action-update').click();
    await expectQuoteAddress(quoteAddress('billing'), { e2e_a_req: 'billing required' });
    const billing = quoteAddress('billing')();
    expect(billing.e2e_a_nsel ?? '').toBe('');
    expect(billing.e2e_a_ndep ?? '').toBe('');
});

test('LUM14: the billing form of the Stripe payment method has the attributes and the rules (not paid here)', { tag: ['@LUM14', '@LUM'] }, async ({ page }) => {
    await openLumaCheckout(page);
    await fillLumaShipping(page, { email: uniqueEmail('lumstripe') });
    await lumaNext(page);
    await page.locator('input[name="payment[method]"][value="stripe_payments"]').check();
    const same = page.locator('.payment-method._active input[name="billing-address-same-as-shipping"]');
    await expect(same).toBeVisible({ timeout: 30_000 });
    await same.uncheck();
    const bill = (code: string) => lumaField(page, '.payment-method._active', code);
    await expect(bill('e2e_a_text')).toBeVisible();
    await expect(bill('e2e_a_nsel')).toBeHidden();
    await bill('e2e_a_nroot').selectOption({ label: 'On' });
    await expect(bill('e2e_a_nsel')).toBeVisible();
    // the other method's form is separate: its fields are not the ones shown
    expect(await page.locator('.payment-method._active [name="custom_attributes[e2e_a_text]"]').count()).toBe(1);
});

test.describe('LUM15: the billing form after the payment methods', () => {
    test.beforeEach(() => {
        setLumaConfig('checkout/options/display_billing_address_on', '1');
    });
    test.afterEach(() => {
        setLumaConfig('checkout/options/display_billing_address_on', '-');
    });

    test('the shared billing form has the attributes and the rules, and its values go on the order', { tag: ['@LUM15', '@LUM'] }, async ({ page }) => {
        await openLumaCheckout(page);
        await fillLumaShipping(page, { email: uniqueEmail('lumshared') });
        await ship(page, 'e2e_a_text').fill('shared ship text');
        await lumaNext(page);
        await page.locator('input[name="payment[method]"][value="checkmo"]').check();
        await page.locator('#billing-address-same-as-shipping-shared').uncheck();
        const bill = (code: string) => lumaField(page, '.billing-address-form', code);
        const core = (name: string) => page.locator(`.billing-address-form [name="${name}"]`).first();
        await expect(bill('e2e_a_text')).toBeVisible();
        await expect(bill('e2e_a_nsel')).toBeHidden();
        await core('firstname').fill('Shared');
        await core('lastname').fill('Billing');
        await core('street[0]').fill('3 Shared Lane');
        await core('city').fill('York');
        await core('postcode').fill('YO1 1AA');
        await core('telephone').fill('01904000000');
        await bill('e2e_a_req').fill('shared required');
        await bill('e2e_a_text').fill('shared billing text');
        await bill('e2e_a_nroot').selectOption({ label: 'On' });
        await expect(bill('e2e_a_nsel')).toBeVisible();
        await page.locator('.checkout-billing-address button.action-update').click();
        await expectQuoteAddress(quoteAddress('billing'), { e2e_a_text: 'shared billing text', e2e_a_req: 'shared required' });
        await lumaPlaceOrder(page);
        const { snapshot } = await placedOrderSnapshot(page);
        expect(snapshot.shipping.e2e_a_text).toMatchObject({ value: 'shared ship text' });
        expect(snapshot.billing.e2e_a_text).toMatchObject({ value: 'shared billing text' });
    });
});
