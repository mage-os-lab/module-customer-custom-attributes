import { benchCommand, createWebsiteCustomer, expect, setAccountValues, test, uniqueEmail } from './helpers';

type Validation = { backend_validator_valid: boolean; account_management_valid: boolean; account_management_messages: string[] };
const validate = (email: string): Validation => JSON.parse(benchCommand('E2E_ASSERT_CMD', ['validate-customer', email])) as Validation;

/**
 * VAL10: core's backend validation of a whole customer (the customer API, AccountManagement::validate(), which the Luma checkout runs
 * before it opens) asks for every required attribute. A required attribute that a dependency rule hides for the customer is not
 * required (Plugin\EavBackendRequiredForHiddenAttribute); one that is shown and empty still is.
 *
 * Fixture: e2e_c_rdep is required and shown when e2e_c_sel is "Silver"; "Gold" hides it.
 */
test.skip(!process.env.E2E_CUSTOMER_PASSWORD, 'E2E_CUSTOMER_PASSWORD is not set');

async function customerHeaders(request: import('@playwright/test').APIRequestContext, email: string): Promise<Record<string, string>> {
    const response = await request.post('/rest/V1/integration/customer/token', { data: { username: email, password: process.env.E2E_CUSTOMER_PASSWORD } });
    expect(response.ok(), 'customer token').toBe(true);
    return { Authorization: `Bearer ${await response.json()}` };
}

async function prepare(email: string, option: string): Promise<void> {
    createWebsiteCustomer(email, 1);
    setAccountValues(email, { e2e_c_sel: 'Gold' });
    benchCommand('E2E_FIXTURE_CMD', ['clear-customer-value', email, 'e2e_c_rdep', 'e2e_c_rmulti']);
    if (option !== 'Gold') {
        benchCommand('E2E_FIXTURE_CMD', ['set-customer-option', email, 'e2e_c_sel', option]);
    }
}

test('VAL10: the customer API saves a customer whose required attribute is hidden by a rule and empty', { tag: ['@VAL10'] }, async ({ request }) => {
    const email = uniqueEmail('val10hidden');
    await prepare(email, 'Gold');
    const headers = await customerHeaders(request, email);
    const me = await (await request.get('/rest/V1/customers/me', { headers })).json();
    const put = await request.put('/rest/V1/customers/me', { headers, data: { customer: { ...me, firstname: 'Hidden' } } });
    expect(put.status(), await put.text()).toBe(200);
    expect((await put.json()).firstname).toBe('Hidden');
});

test('VAL10: a required attribute that the rule shows and that is empty is still refused', { tag: ['@VAL10'] }, async ({ request }) => {
    const email = uniqueEmail('val10shown');
    await prepare(email, 'Silver');
    const headers = await customerHeaders(request, email);
    const me = await (await request.get('/rest/V1/customers/me', { headers })).json();
    const put = await request.put('/rest/V1/customers/me', { headers, data: { customer: { ...me, firstname: 'Shown' } } });
    expect(put.status(), await put.text()).toBe(400);
});

test('VAL10: core\'s validation of the whole customer (AccountManagement::validate, run by the Luma checkout) accepts a hidden empty required attribute', { tag: ['@VAL10'] }, async () => {
    const email = uniqueEmail('val10core');
    await prepare(email, 'Gold');
    const result = validate(email);
    expect(result.account_management_messages).toEqual([]);
    expect(result.account_management_valid).toBe(true);
    expect(result.backend_validator_valid).toBe(true);
});

test('VAL10: the same validation still refuses the attribute when the rule shows it and it is empty', { tag: ['@VAL10'] }, async () => {
    const email = uniqueEmail('val10coreshown');
    await prepare(email, 'Silver');
    const result = validate(email);
    expect(result.account_management_valid).toBe(false);
    expect(result.account_management_messages.join(' ')).toMatch(/rdep|required/i);
});
