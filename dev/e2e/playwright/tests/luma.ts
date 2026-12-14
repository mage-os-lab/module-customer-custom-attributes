import type { Locator, Page } from '@playwright/test';
import { benchCommand, expect, test } from './helpers';

/**
 * The Luma storefront (Luma theme and the core Knockout checkout, website `uk`, GBP, country GB), from E2E_LUMA_BASE_URL. Empty when the
 * store has none: the LUM specs are skipped. The main website (E2E_BASE_URL) is the Hyvä one.
 */
export const LUMA = (process.env.E2E_LUMA_BASE_URL || '').replace(/\/+$/, '');
export const LUMA_WEBSITE_ID = 4;
const PRODUCT = process.env.E2E_PRODUCT_URL || '/strive-shoulder-pack.html';

/** Skips every test of the file when the store has no Luma website. */
export function requireLuma(): void {
    test.skip(!LUMA, 'E2E_LUMA_BASE_URL is not set (the Luma website, store code uk)');
}

/** A customer of the Luma website with one saved address in Great Britain (the only country of that website) and these custom values. */
export function setLumaSavedAddress(email: string, values: Record<string, string> = {}): void {
    benchCommand('E2E_FIXTURE_CMD', ['set-address', email, '--gb', ...Object.entries(values).map(([code, value]) => `${code}=${value}`)]);
}

/** Adds the test product to the cart of the page's session and opens the Luma checkout (shipping step). */
export async function openLumaCheckout(page: Page, guest = true): Promise<void> {
    // A new visitor has no session yet, and Stripe's express checkout calls the REST API from the product page without one: each
    // of these requests opens a session of its own, and one answered after the add to cart replaces the session that holds the cart.
    // Get the session first (the page shares its cookies with page.request).
    await page.request.get(`${LUMA}/customer/section/load/?sections=cart`);
    await page.goto(`${LUMA}${PRODUCT}`);
    // the add to cart request must be answered before the checkout is opened (a cart that is still empty redirects to the cart page)
    const [added] = await Promise.all([
        page.waitForResponse((response) => /checkout\/cart\/add/.test(response.url()), { timeout: 30_000 }),
        page.locator('#product-addtocart-button').click(),
    ]);
    expect(added.status()).toBeLessThan(400);
    // let the cart section of the browser storage catch up
    await page.waitForTimeout(3000);
    await page.goto(`${LUMA}/checkout/`, { waitUntil: 'domcontentloaded' });
    if (guest) {
        await expect(page.locator('#shipping-new-address-form input[name="firstname"]')).toBeVisible({ timeout: 60_000 });
    } else {
        await expect(page.locator('#checkout-step-shipping')).toBeVisible({ timeout: 60_000 });
    }
}

/** The custom attribute field (input, select, textarea) of a Luma address form: `scope` is a CSS selector of the form. */
export const lumaField = (page: Page, scope: string, code: string): Locator => page.locator(`${scope} [name="custom_attributes[${code}]"]`).first();

export const SHIPPING = '#shipping-new-address-form';
/** The billing form of the chosen payment method. */
export const BILLING = '.payment-method._active .billing-address-form, .payment-method._active .payment-method-billing-address';

/** Fills the core fields of the shipping address (Great Britain) and the always required fixture attribute. */
export async function fillLumaShipping(page: Page, overrides: Record<string, string> = {}): Promise<void> {
    const values: Record<string, string> = {
        firstname: 'Luma', lastname: 'Shopper', 'street[0]': '1 High Street', city: 'London', postcode: 'SW1A 1AA', telephone: '02075550100',
        'custom_attributes[e2e_a_req]': 'required value', ...overrides,
    };
    const email = values['email'];
    delete values['email'];
    if (email !== undefined) {
        await page.locator('#customer-email').first().fill(email);
    }
    for (const [name, value] of Object.entries(values)) {
        await page.locator(`${SHIPPING} [name="${name}"]`).first().fill(value);
    }
}

/** Chooses the only shipping method and goes to the payment step. */
export async function lumaNext(page: Page): Promise<void> {
    await page.locator('#checkout-shipping-method-load input[type=radio]').first().check();
    // Core estimates the rates 2 s after the last address edit and replaces the quote's shipping address. A click before that leaves the
    // billing address a copy of the old one, so the payment step opens with "same as shipping" unticked.
    await page.waitForTimeout(2500);
    await page.locator('button.continue').click();
    await expect(page.locator('input[name="payment[method]"][value="checkmo"]')).toBeVisible({ timeout: 30_000 });
}

/** Chooses Check / Money order and clicks Place Order. */
export async function lumaPlaceOrder(page: Page): Promise<void> {
    await page.locator('input[name="payment[method]"][value="checkmo"]').check();
    await page.locator('.payment-method._active button.action.primary.checkout').click();
}

/** Fills the quote's guest e-mail wait-free: what the shipping step saved on the quote, polled from the database. */
export async function expectQuoteAddress(quoteValues: () => Record<string, string>, expected: Record<string, string>): Promise<void> {
    await expect.poll(() => {
        try {
            return quoteValues();
        } catch {
            return {};
        }
    }, { timeout: 30_000 }).toMatchObject(expected);
}

/** A setting of the Luma website (`fixtures.php set-website-config`); `'-'` removes it. */
export function setLumaConfig(path: string, value: string): void {
    benchCommand('E2E_FIXTURE_CMD', ['set-website-config', path, String(LUMA_WEBSITE_ID), value]);
}

/** The e2e fixtures' product (a simple, in-stock one). */
export const PRODUCT_SKU = process.env.E2E_SKU || '24-MB04';
