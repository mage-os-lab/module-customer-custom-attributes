<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Test\Unit\Service;

use MageOS\CustomerCustomAttributes\Service\CheckoutPositions;
use PHPUnit\Framework\TestCase;

class CheckoutPositionsTest extends TestCase
{
    public function testSevenPositionsWithLabels(): void
    {
        self::assertCount(7, (new CheckoutPositions())->labels());
        self::assertSame(array_keys((new CheckoutPositions())->labels()), (new CheckoutPositions())->codes());
        self::assertSame('Above Shipping Address', (new CheckoutPositions())->labels()[CheckoutPositions::SHIPPING_ADDRESS_ABOVE]);
    }

    public function testShippingPositions(): void
    {
        self::assertTrue((new CheckoutPositions())->isShippingPosition('shipping_address_above'));
        self::assertTrue((new CheckoutPositions())->isShippingPosition('shipping_methods_below'));
        self::assertFalse((new CheckoutPositions())->isShippingPosition('payment_above'));
        self::assertFalse((new CheckoutPositions())->isShippingPosition('order_summary'));
        self::assertFalse((new CheckoutPositions())->isShippingPosition(null));
    }

    public function testValidation(): void
    {
        self::assertTrue((new CheckoutPositions())->isValid('order_summary'));
        self::assertFalse((new CheckoutPositions())->isValid('bogus'));
        self::assertFalse((new CheckoutPositions())->isValid(5));
        self::assertFalse((new CheckoutPositions())->isValid(null));
        self::assertTrue((new CheckoutPositions())->isValid((new CheckoutPositions())->default()));
    }
}
