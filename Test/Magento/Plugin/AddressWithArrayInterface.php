<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Test\Magento\Plugin;

/**
 * What the customer address stub of QuoteAddressCustomerAddressConversionTest answers.
 */
interface AddressWithArrayInterface
{
    public function getCustomAttribute($code);

    // phpcs:ignore PHPCompatibility.FunctionNameRestrictions.ReservedFunctionNames -- Magento's own method name
    public function __toArray(): array;
}
