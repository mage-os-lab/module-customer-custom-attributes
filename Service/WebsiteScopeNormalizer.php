<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Service;

/**
 * Turns the per-website values posted by the attribute edit form into rows for core's website scope table
 * (customer_eav_attribute_website): enabled, required and default value. An empty choice means "use the default", stored
 * as NULL, which core reads as "no override".
 *
 * Pure PHP, no Magento imports.
 */
class WebsiteScopeNormalizer
{
    public const MAX_DEFAULT_LENGTH = 1000;

    /**
     * Turn the posted website settings into rows to store.
     *
     * @param array<mixed> $posted scope[<website id>][is_visible|is_required|default_value]
     * @param string $inputType the attribute's input type
     * @param int[] $websiteIds the websites that exist
     * @return array{rows: array<int, array{is_visible: int|null, is_required: int|null, default_value: string|null}>, errors: list<array{message: string, args: list<int>}>}
     */
    public function normalize(array $posted, string $inputType, array $websiteIds): array
    {
        $rows = [];
        $errors = [];
        foreach ($websiteIds as $websiteId) {
            $values = $posted[$websiteId] ?? null;
            if (!is_array($values)) {
                continue;
            }
            $rows[$websiteId] = [
                'is_visible' => $this->flag($values['is_visible'] ?? '', '"Enabled" of website %1 must be Use Default, Yes or No.', $websiteId, $errors),
                'is_required' => $this->flag($values['is_required'] ?? '', '"Required" of website %1 must be Use Default, Yes or No.', $websiteId, $errors),
                'default_value' => $this->defaultValue($values['default_value'] ?? '', $inputType, $websiteId, $errors),
            ];
        }
        return ['rows' => $rows, 'errors' => $errors];
    }

    /**
     * Read a yes, no or "use default" setting.
     *
     * @param mixed $value
     * @param string $message
     * @param int $websiteId
     * @param list<array{message:string,args:list<int>}> $errors
     * @return int|null
     */
    private function flag(mixed $value, string $message, int $websiteId, array &$errors): ?int
    {
        if ($value === '' || $value === null) {
            return null;
        }
        if ($value === '0' || $value === '1' || $value === 0 || $value === 1) {
            return (int) $value;
        }
        $errors[] = ['message' => $message, 'args' => [$websiteId]];
        return null;
    }

    /**
     * Read the default value of a website.
     *
     * @param mixed $value
     * @param string $inputType
     * @param int $websiteId
     * @param list<array{message:string,args:list<int>}> $errors
     * @return string|null
     */
    private function defaultValue(mixed $value, string $inputType, int $websiteId, array &$errors): ?string
    {
        if (!is_scalar($value) || trim((string) $value) === '') {
            return null;
        }
        $value = trim((string) $value);
        if (!in_array($inputType, ['text', 'textarea', 'boolean'], true)) {
            return null;
        }
        if ($inputType === 'boolean' && $value !== '0' && $value !== '1') {
            $errors[] = ['message' => 'The default value of website %1 must be Yes or No.', 'args' => [$websiteId]];
            return null;
        }
        if (mb_strlen($value) > self::MAX_DEFAULT_LENGTH) {
            $errors[] = [
                'message' => 'The default value of website %1 is longer than %2 characters.',
                'args' => [$websiteId, self::MAX_DEFAULT_LENGTH],
            ];
            return null;
        }
        return $value;
    }
}
