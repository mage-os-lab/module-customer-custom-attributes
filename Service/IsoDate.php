<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Service;

/**
 * A date as a native date input sends it: YYYY-MM-DD, and a real calendar day.
 */
class IsoDate
{
    /**
     * Whether the value is a real date in the form YYYY-MM-DD.
     *
     * @param mixed $value
     * @return bool
     */
    public function isIsoDate(mixed $value): bool
    {
        if (!is_string($value) || preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $parts) !== 1) {
            return false;
        }
        return checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1]);
    }
}
