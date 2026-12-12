<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Service;

/**
 * Checks an attribute code before it is created. Attribute values are carried as data keys on quote and order
 * objects, so a code must not collide with a column of those tables.
 *
 * Pure PHP, no Magento imports.
 */
class AttributeCodeValidator
{
    /**
     * Get the error message of an attribute code, null when it is valid.
     *
     * @param string $code
     * @param int $maxLength
     * @param string[] $reservedCodes codes that may not be used (column names of the related tables)
     * @return array{message:string,args:list<int|string>}|null the message to translate with its values, null when the code is valid
     */
    public function validate(string $code, int $maxLength, array $reservedCodes = []): ?array
    {
        if ($code === '') {
            return ['message' => 'Attribute code is required.', 'args' => []];
        }
        if (!preg_match('/^[a-z][a-z0-9_]*$/', $code)) {
            return [
                'message' => 'Attribute code may only contain lowercase letters, digits and underscores, and must start with a letter.',
                'args' => [],
            ];
        }
        if (strlen($code) > $maxLength) {
            return ['message' => 'Attribute code must not be longer than %1 characters.', 'args' => [$maxLength]];
        }
        if (in_array($code, $reservedCodes, true)) {
            return ['message' => '"%1" is reserved and cannot be used as an attribute code.', 'args' => [$code]];
        }
        return null;
    }

    /**
     * The codes that would become one of these columns with the prefix: the quote and the order carry the customer's values as customer_<code>, so a customer attribute "note" would read and write the column customer_note.
     *
     * @param string[] $columns
     * @param string $prefix
     * @return string[]
     */
    public function prefixedColumnCodes(array $columns, string $prefix): array
    {
        $codes = [];
        foreach ($columns as $column) {
            if ($prefix !== '' && str_starts_with($column, $prefix) && strlen($column) > strlen($prefix)) {
                $codes[] = substr($column, strlen($prefix));
            }
        }
        return $codes;
    }
}
