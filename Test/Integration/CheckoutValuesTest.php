<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Test\Integration;

use MageOS\CustomerCustomAttributes\Test\Integration\Fixture\CustomAttribute as AttributeFixture;
use Magento\Catalog\Test\Fixture\Product as ProductFixture;
use Magento\Checkout\Api\Data\ShippingInformationInterface;
use Magento\Checkout\Api\ShippingInformationManagementInterface;
use Magento\Customer\Api\AddressRepositoryInterface;
use Magento\Customer\Api\CustomerRepositoryInterface;
use Magento\Customer\Test\Fixture\Customer as CustomerFixture;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\ObjectManagerInterface;
use Magento\Quote\Api\CartManagementInterface;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Quote\Api\Data\AddressInterface;
use Magento\Quote\Api\Data\AddressInterfaceFactory;
use Magento\Quote\Model\Quote\Address as QuoteAddress;
use Magento\Quote\Test\Fixture\AddProductToCart as AddProductToCartFixture;
use Magento\Quote\Test\Fixture\CustomerCart as CustomerCartFixture;
use Magento\Quote\Test\Fixture\GuestCart as GuestCartFixture;
use Magento\Sales\Api\Data\OrderInterface;
use Magento\Sales\Api\OrderRepositoryInterface;
use Magento\TestFramework\Fixture\AppArea;
use Magento\TestFramework\Fixture\AppIsolation;
use Magento\TestFramework\Fixture\DataFixture;
use Magento\TestFramework\Fixture\DataFixtureStorageManager;
use Magento\TestFramework\Fixture\DbIsolation;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;

/**
 * Custom attribute values on their way from the cart to the order, through the real plugins, observers and tables: the checkout's
 * own services save the address and place the order, the order repository reads it back.
 */
#[AppArea('frontend')]
#[AppIsolation(true)]
#[DbIsolation(true)]
class CheckoutValuesTest extends TestCase
{
    private const DOOR_CODE = [
        'entity' => 'address',
        'code' => 'it_door_code',
        'label' => 'Door code',
        'forms' => ['customer_address_edit', 'mageos_hyva_checkout'],
    ];
    private const INTERNAL_NOTE = [
        'entity' => 'address',
        'code' => 'it_internal',
        'label' => 'Internal note',
        'forms' => ['adminhtml_customer_address'],
    ];
    private const MEMBERSHIP = [
        'entity' => 'customer',
        'code' => 'it_membership',
        'label' => 'Membership number',
        'forms' => ['adminhtml_customer', 'customer_account_edit'],
    ];

    /** @var ObjectManagerInterface */
    private ObjectManagerInterface $objectManager;

    protected function setUp(): void
    {
        $this->objectManager = Bootstrap::getObjectManager();
    }

    #[DataFixture(AttributeFixture::class, self::DOOR_CODE, as: 'attribute')]
    #[DataFixture(ProductFixture::class, as: 'product')]
    #[DataFixture(GuestCartFixture::class, as: 'cart')]
    #[DataFixture(AddProductToCartFixture::class, ['cart_id' => '$cart.id$', 'product_id' => '$product.id$'])]
    public function testGuestCheckoutValuesAreKeptOnTheOrderAndSurviveTheAttribute(): void
    {
        $order = $this->checkout($this->cartId(), ['it_door_code' => 'B-12'], 'guest@example.com');

        self::assertSame(['it_door_code' => 'B-12'], $this->addressValues($order->getBillingAddress()));
        $shipping = $order->getExtensionAttributes()->getShippingAssignments()[0]->getShipping()->getAddress();
        self::assertSame(['it_door_code' => 'B-12'], $this->addressValues($shipping));
        self::assertSame('Door code', $shipping->getExtensionAttributes()->getCustomAttributeValues()[0]->getAttributeLabel());

        // The order keeps its own copy: it must not change when the store drops the attribute later.
        DataFixtureStorageManager::getStorage()->get('attribute')->delete();
        $this->objectManager->get(EavConfig::class)->clear();

        $reloaded = $this->objectManager->create(OrderRepositoryInterface::class)->get((int) $order->getEntityId());
        self::assertSame(['it_door_code' => 'B-12'], $this->addressValues($reloaded->getBillingAddress()));
    }

    #[DataFixture(AttributeFixture::class, self::DOOR_CODE + ['required' => true])]
    #[DataFixture(ProductFixture::class, as: 'product')]
    #[DataFixture(GuestCartFixture::class, as: 'cart')]
    #[DataFixture(AddProductToCartFixture::class, ['cart_id' => '$cart.id$', 'product_id' => '$product.id$'])]
    public function testAnOrderWithoutARequiredValueIsRefused(): void
    {
        $this->expectException(LocalizedException::class);
        $this->expectExceptionMessage('Door code');

        $this->checkout($this->cartId(), [], 'guest@example.com');
    }

    #[DataFixture(AttributeFixture::class, self::DOOR_CODE)]
    #[DataFixture(AttributeFixture::class, self::INTERNAL_NOTE)]
    #[DataFixture(ProductFixture::class, as: 'product')]
    #[DataFixture(GuestCartFixture::class, as: 'cart')]
    #[DataFixture(AddProductToCartFixture::class, ['cart_id' => '$cart.id$', 'product_id' => '$product.id$'])]
    public function testAValueForAnAttributeTheCheckoutDoesNotShowIsDropped(): void
    {
        // as a REST client could send it
        $values = ['it_door_code' => 'B-12', 'it_internal' => 'set by the customer'];
        $order = $this->checkout($this->cartId(), $values, 'guest@example.com');

        self::assertSame(['it_door_code' => 'B-12'], $this->addressValues($order->getBillingAddress()));
    }

    #[DataFixture(AttributeFixture::class, self::DOOR_CODE)]
    #[DataFixture(AttributeFixture::class, self::MEMBERSHIP)]
    #[DataFixture(ProductFixture::class, as: 'product')]
    #[DataFixture(CustomerFixture::class, ['addresses' => [['default_billing' => true, 'default_shipping' => true]]], as: 'customer')]
    #[DataFixture(CustomerCartFixture::class, ['customer_id' => '$customer.id$'], as: 'cart')]
    #[DataFixture(AddProductToCartFixture::class, ['cart_id' => '$cart.id$', 'product_id' => '$product.id$'])]
    public function testSavedAddressAndAccountValuesReachTheOrder(): void
    {
        $customers = $this->objectManager->get(CustomerRepositoryInterface::class);
        $customer = $customers->getById((int) DataFixtureStorageManager::getStorage()->get('customer')->getId());
        $customer->setCustomAttribute('it_membership', 'M-778');
        $customers->save($customer);

        $addresses = $this->objectManager->get(AddressRepositoryInterface::class);
        $saved = $addresses->getById((int) $customer->getDefaultShipping());
        $saved->setCustomAttribute('it_door_code', 'C-3');
        $addresses->save($saved);
        $saved = $addresses->getById((int) $saved->getId());
        self::assertSame('C-3', $saved->getCustomAttribute('it_door_code')?->getValue());

        $address = function () use ($saved, $customer): AddressInterface {
            $address = $this->objectManager->create(QuoteAddress::class)->importCustomerAddressData($saved);
            $address->setEmail($customer->getEmail());
            return $address;
        };
        $order = $this->place($this->cartId(), $address(), $address());

        self::assertSame(['it_door_code' => 'C-3'], $this->addressValues($order->getBillingAddress()));
        $values = $order->getExtensionAttributes()->getCustomerAttributeValues();
        self::assertCount(1, $values);
        self::assertSame(['it_membership', 'M-778'], [$values[0]->getAttributeCode(), $values[0]->getValue()]);
    }

    /**
     * A guest checkout with one address for billing and shipping.
     *
     * @param array<string,string> $values custom attribute values of the address
     */
    private function checkout(int $cartId, array $values, string $email): OrderInterface
    {
        // two objects, as the checkout sends one for shipping and one for billing
        $address = function () use ($values, $email): AddressInterface {
            /** @var AddressInterface $address */
            $address = $this->objectManager->get(AddressInterfaceFactory::class)->create();
            $address->setFirstname('Jane')->setLastname('Doe')->setStreet(['1 Main Street'])->setCity('Austin')->setRegionId(57)
                ->setPostcode('78701')->setCountryId('US')->setTelephone('5550100')->setEmail($email);
            foreach ($values as $code => $value) {
                $address->setCustomAttribute($code, $value);
            }
            return $address;
        };

        $carts = $this->objectManager->get(CartRepositoryInterface::class);
        $cart = $carts->get($cartId);
        $cart->setCustomerEmail($email)->setCustomerIsGuest(true);
        $carts->save($cart);

        return $this->place($cartId, $address(), $address());
    }

    /**
     * Save the address and shipping method the way the checkout does, then place the order.
     */
    private function place(int $cartId, AddressInterface $shipping, AddressInterface $billing): OrderInterface
    {
        $information = $this->objectManager->create(ShippingInformationInterface::class);
        $information->setShippingAddress($shipping)->setBillingAddress($billing)
            ->setShippingCarrierCode('flatrate')->setShippingMethodCode('flatrate');
        $this->objectManager->get(ShippingInformationManagementInterface::class)->saveAddressInformation($cartId, $information);

        $carts = $this->objectManager->get(CartRepositoryInterface::class);
        $cart = $carts->getActive($cartId);
        $cart->getPayment()->setMethod('checkmo');
        $carts->save($cart);

        $orderId = (int) $this->objectManager->get(CartManagementInterface::class)->placeOrder($cartId);

        return $this->objectManager->create(OrderRepositoryInterface::class)->get($orderId);
    }

    private function cartId(): int
    {
        return (int) DataFixtureStorageManager::getStorage()->get('cart')->getId();
    }

    /**
     * @return array<string,string> the custom values of an order address, by code
     */
    private function addressValues(object $address): array
    {
        $values = [];
        foreach ((array) $address->getExtensionAttributes()?->getCustomAttributeValues() as $value) {
            $values[$value->getAttributeCode()] = $value->getValue();
        }
        return $values;
    }
}
