import {
    accountValues, benchCommand, createWebsiteCustomer, dropQuotes, expect, loginOn, placedOrderSnapshot, setAccountValues, test, uniqueEmail,
} from './helpers';
import { LUMA, LUMA_WEBSITE_ID, lumaNext, lumaPlaceOrder, openLumaCheckout, requireLuma, setLumaSavedAddress } from './luma';

/**
 * LUM9: a logged-in customer with a saved address in the Luma checkout: the address card lists the values as "Label: value", and the
 * saved address's values are on the order.
 * LUM10: a customer whose required customer attribute is hidden by a rule and empty can open the checkout (core's customer validation,
 * which the Luma checkout runs first, would send them to Account Information); when the rule shows the attribute and it is empty,
 * the customer is still invalid and core's redirect stays.
 */
requireLuma();
test.use({ baseURL: LUMA || undefined });

test('LUM9: the saved address card shows the values and the order keeps them', { tag: ['@LUM9', '@LUM'] }, async ({ page }) => {
    test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');
    const email = uniqueEmail('lumsaved');
    createWebsiteCustomer(email, LUMA_WEBSITE_ID);
    setLumaSavedAddress(email, { e2e_a_text: 'saved text', e2e_a_req: 'saved required', e2e_a_sel: 'North', e2e_a_dep: 'saved dependent', e2e_a_multi: 'Red|Blue', e2e_a_date: '2026-08-08' });
    dropQuotes(email);
    await loginOn(page, LUMA, email);
    await openLumaCheckout(page, false);

    const card = page.locator('.shipping-address-item.selected-item').first();
    await expect(card).toBeVisible();
    await expect(card).toContainText('E2E Address Text: saved text');
    await expect(card).toContainText('E2E Address Select: North');
    await expect(card).toContainText(/E2E Address Multi:\s*Red,\s*Blue/);
    const text = await card.innerText();
    expect(text).not.toMatch(/E2E Address [A-Za-z ]+: 0\b/);
    expect(text).not.toMatch(/:\s*\n\s*\n/);

    await lumaNext(page);
    await lumaPlaceOrder(page);
    const { snapshot } = await placedOrderSnapshot(page);
    expect(snapshot.shipping.e2e_a_text).toMatchObject({ value: 'saved text' });
    expect(snapshot.shipping.e2e_a_sel).toMatchObject({ value_label: 'North' });
    expect(snapshot.shipping.e2e_a_dep).toMatchObject({ value: 'saved dependent' });
    expect(snapshot.billing.e2e_a_text, 'billing is the same saved address').toMatchObject({ value: 'saved text' });
});

test('LUM10: a hidden empty required customer attribute does not block the Luma checkout; a shown one does', { tag: ['@LUM10', '@LUM'] }, async ({ page }) => {
    test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');
    const email = uniqueEmail('lumhidden');
    createWebsiteCustomer(email, LUMA_WEBSITE_ID);
    // Gold hides the required dependents (e2e_c_rdep, e2e_c_rmulti): they are empty and not required for this customer
    setAccountValues(email, { e2e_c_sel: 'Gold' });
    benchCommand('E2E_FIXTURE_CMD', ['clear-customer-value', email, 'e2e_c_rdep', 'e2e_c_rmulti']);
    expect(accountValues(email).customer_attributes.e2e_c_rdep ?? null, 'the precondition: empty').toBeNull();
    setLumaSavedAddress(email, { e2e_a_req: 'saved required' });
    dropQuotes(email);
    await loginOn(page, LUMA, email);
    await openLumaCheckout(page, false);
    await expect(page).toHaveURL(/\/checkout\/?(#.*)?$/);
    await expect(page.locator('#checkout-step-shipping')).toBeVisible();

    // Silver shows them and they are empty: the customer is invalid, core sends them to Account Information
    benchCommand('E2E_FIXTURE_CMD', ['set-customer-option', email, 'e2e_c_sel', 'Silver']);
    await page.goto(`${LUMA}/checkout/`);
    await expect(page).toHaveURL(/customer\/account\/edit/, { timeout: 30_000 });
});
