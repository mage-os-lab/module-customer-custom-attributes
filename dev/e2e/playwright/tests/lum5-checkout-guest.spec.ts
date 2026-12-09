import {
    expect, placedOrderSnapshot, quoteValues, test, uniqueEmail,
} from './helpers';
import {
    BILLING, expectQuoteAddress, fillLumaShipping, LUMA, lumaField, lumaNext, lumaPlaceOrder, openLumaCheckout, requireLuma, SHIPPING,
} from './luma';

/**
 * LUM5 to LUM8, LUM11 (client side): a guest in the Luma checkout (core Knockout checkout, website uk). The address attributes of the
 * "Checkout Address Forms" are in the shipping form and in the billing form of the payment method, follow the dependency rules,
 * are saved with the addresses, shown in the address summaries and kept on the order.
 */
requireLuma();
test.use({ baseURL: LUMA || undefined });

const quoteAddress = (kind: 'shipping' | 'billing') => (): Record<string, string> => (quoteValues('@latest').addresses ?? {})[kind] ?? {};

test('LUM5 to LUM8: a guest fills the shipping and a different billing address with rules; values reach the quote, the summaries and the order', { tag: ['@LUM5~', '@LUM6', '@LUM7', '@LUM8', '@LUM'] }, async ({ page }) => {
    await openLumaCheckout(page);
    const ship = (code: string) => lumaField(page, SHIPPING, code);

    // LUM5: rules in the shipping form (select parent, radio parent, checkbox parent, multiple select parent, nested chain)
    for (const code of ['e2e_a_dep', 'e2e_a_cdep', 'e2e_a_mdep', 'e2e_a_rdep', 'e2e_a_nsel', 'e2e_a_ndep', 'e2e_a_odep']) {
        await expect(ship(code), `${code} hidden at first`).toBeHidden();
    }
    await page.locator(SHIPPING).getByRole('radio', { name: 'North', exact: true }).check();
    await expect(ship('e2e_a_dep')).toBeVisible();
    await page.locator(SHIPPING).getByRole('checkbox', { name: 'Two', exact: true }).check();
    await expect(ship('e2e_a_cdep')).toBeVisible();
    await ship('e2e_a_multi').selectOption([{ label: 'Red' }, { label: 'Blue' }]);
    await expect(ship('e2e_a_mdep')).toBeVisible();
    await ship('e2e_a_nroot').selectOption({ label: 'On' });
    await ship('e2e_a_nsel').selectOption({ label: 'Yes' });
    await expect(ship('e2e_a_ndep')).toBeVisible();
    // a value typed in a field the rules then hide is dropped
    await ship('e2e_a_osel').selectOption({ label: 'Alpha' });
    await ship('e2e_a_odep').fill('typed under alpha');
    await ship('e2e_a_osel').selectOption({ label: 'Beta' });
    await expect(ship('e2e_a_odep')).toBeHidden();

    await fillLumaShipping(page, { email: uniqueEmail('lumguest') });
    await ship('e2e_a_text').fill('ship text');
    await ship('e2e_a_area').fill('ship area');
    await ship('e2e_a_date').fill('2026-08-08');
    await ship('e2e_a_dep').fill('north dependent');
    await ship('e2e_a_cdep').fill('two dependent');
    await ship('e2e_a_mdep').fill('multi dependent');
    await ship('e2e_a_ndep').fill('nested leaf');

    // LUM11 (client side): a required dependent that is shown and empty stops the step
    await ship('e2e_a_rsel').selectOption({ label: 'Show' });
    await expect(ship('e2e_a_rdep')).toBeVisible();
    await page.locator('#checkout-shipping-method-load input[type=radio]').first().check();
    await page.locator('button.continue').click();
    await expect(page.locator(`${SHIPPING} .field-error, ${SHIPPING} .mage-error`).first()).toBeVisible();
    await expect(page.locator('input[name="payment[method]"][value="checkmo"]')).toBeHidden();
    await ship('e2e_a_rdep').fill('required dependent');
    await lumaNext(page);

    // LUM6: the values are on the quote address; list values as "17,18" (no line breaks); nothing from the hidden field
    await expectQuoteAddress(quoteAddress('shipping'), {
        e2e_a_text: 'ship text', e2e_a_area: 'ship area', e2e_a_dep: 'north dependent', e2e_a_cdep: 'two dependent',
        e2e_a_mdep: 'multi dependent', e2e_a_ndep: 'nested leaf', e2e_a_rdep: 'required dependent',
    });
    const quoted = quoteAddress('shipping')();
    expect(quoted.e2e_a_multi).toMatch(/^\d+,\d+$/);
    expect(quoted.e2e_a_chk).toMatch(/^\d+$/);
    expect(quoted.e2e_a_date).toContain('2026-08-08');
    expect(quoted.e2e_a_odep ?? '', 'the value typed under the option that was then changed').toBe('');
    expect(JSON.stringify(quoted)).not.toContain('prepared-for-send');

    // LUM7: the summary of the shipping address ("Ship To") shows "Label: value" with option labels and no empty lines
    const shipTo = page.locator('.shipping-information');
    await expect(shipTo).toContainText('E2E Address Text: ship text');
    await expect(shipTo).toContainText(/E2E Address Multi:\s*Red,\s*Blue/);
    await expect(shipTo).toContainText(/E2E Address Date:\s*2026-08-08|E2E Address Date:\s*Aug/);
    expect(await shipTo.innerText()).not.toMatch(/:\s*\n\s*\n/);

    // LUM8: a different billing address with its own values and the nested rules in the billing form
    await page.locator('input[name="payment[method]"][value="checkmo"]').check();
    const same = page.locator('.payment-method._active input[name="billing-address-same-as-shipping"]');
    await same.uncheck();
    const bill = (code: string) => lumaField(page, '.payment-method._active', code);
    await expect(bill('e2e_a_text')).toBeVisible();
    await expect(bill('e2e_a_ndep')).toBeHidden();
    await expect(bill('e2e_a_nsel')).toBeHidden();
    const core = (name: string) => page.locator(`.payment-method._active [name="${name}"]`).first();
    await core('firstname').fill('Bill');
    await core('lastname').fill('Different');
    await core('street[0]').fill('2 Billing Road');
    await core('city').fill('Leeds');
    await core('postcode').fill('LS1 1AA');
    await core('telephone').fill('01132000000');
    await bill('e2e_a_req').fill('billing required');
    await bill('e2e_a_text').fill('billing text');
    await bill('e2e_a_nroot').selectOption({ label: 'On' });
    await expect(bill('e2e_a_nsel')).toBeVisible();
    await bill('e2e_a_nsel').selectOption({ label: 'Yes' });
    await expect(bill('e2e_a_ndep')).toBeVisible();
    await bill('e2e_a_ndep').fill('billing leaf');
    await bill('e2e_a_multi').selectOption([{ label: 'Green' }]);
    await page.locator('.payment-method._active button.action-update').click();
    await expectQuoteAddress(quoteAddress('billing'), { e2e_a_text: 'billing text', e2e_a_ndep: 'billing leaf', e2e_a_req: 'billing required' });
    expect(quoteAddress('billing')().e2e_a_multi).toMatch(/^\d+$/);
    await expect(page.locator('.payment-method._active .billing-address-details')).toContainText('E2E Address Text: billing text');

    await lumaPlaceOrder(page);
    const { snapshot } = await placedOrderSnapshot(page);
    expect(snapshot.shipping.e2e_a_text).toMatchObject({ value: 'ship text' });
    expect(snapshot.shipping.e2e_a_multi.value_label).toBe('Red, Blue');
    expect(snapshot.billing.e2e_a_text).toMatchObject({ value: 'billing text' });
    expect(snapshot.billing.e2e_a_ndep).toMatchObject({ value: 'billing leaf' });
    expect(snapshot.billing.e2e_a_multi.value_label).toBe('Green');
});

test('LUM5: a required address attribute left empty stops the shipping step with the field message', { tag: ['@LUM5', '@VAL1~', '@LUM'] }, async ({ page }) => {
    await openLumaCheckout(page);
    await fillLumaShipping(page, { email: uniqueEmail('lumreq'), 'custom_attributes[e2e_a_req]': '' });
    await page.locator('#checkout-shipping-method-load input[type=radio]').first().check();
    await page.locator('button.continue').click();
    await expect(page.locator(`${SHIPPING} .field-error, ${SHIPPING} .mage-error`).first()).toBeVisible();
    await expect(page.locator('input[name="payment[method]"][value="checkmo"]')).toBeHidden();
});

// the billing selector is kept for the other specs of the Luma checkout
void BILLING;
