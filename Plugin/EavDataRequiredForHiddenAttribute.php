<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Plugin;

use MageOS\CustomerCustomAttributes\Model\AddressAttributeProvider;
use MageOS\CustomerCustomAttributes\Model\CustomerAttributeProvider;
use MageOS\CustomerCustomAttributes\Model\Dependency\VisibilityService;
use MageOS\CustomerCustomAttributes\Model\Attribute\RequiredFlag;
use MageOS\CustomerCustomAttributes\Service\EntityDefinitions;
use MageOS\CustomerCustomAttributes\Service\ValueNormalizer;
use Magento\Eav\Model\Attribute\Data\AbstractData;

/**
 * Core validates a saved customer address (account address form, address book update at checkout, order placement) and a saved
 * customer (account information form, registration, admin) and requires every required attribute. A required attribute that a
 * dependency rule or a customer group restriction hides has no value by design (a hidden field is disabled in the browser and
 * not submitted), so it is not required while the entity is validated.
 */
class EavDataRequiredForHiddenAttribute
{
    private const ENTITY_TYPES = ['customer' => EntityDefinitions::CUSTOMER, 'customer_address' => EntityDefinitions::ADDRESS];

    /**
     * EavDataRequiredForHiddenAttribute constructor.
     *
     * @param AddressAttributeProvider $addressAttributes
     * @param CustomerAttributeProvider $customerAttributes
     * @param VisibilityService $visibility
     * @param ValueNormalizer $normalizer
     * @param RequiredFlag $requiredFlag
     */
    public function __construct(
        private readonly AddressAttributeProvider $addressAttributes,
        private readonly CustomerAttributeProvider $customerAttributes,
        private readonly VisibilityService $visibility,
        private readonly ValueNormalizer $normalizer,
        private readonly RequiredFlag $requiredFlag
    ) {
    }

    /**
     * Do not require a value for a hidden attribute.
     *
     * @param AbstractData $subject
     * @param callable $proceed
     * @param string|array<mixed>|bool|null $value false when the attribute was not submitted at all (a hidden field is disabled in the
     *                                      browser, so the form does not send it)
     * @return bool|array<mixed>
     */
    public function aroundValidateValue(AbstractData $subject, callable $proceed, $value)
    {
        $attribute = $subject->getAttribute();
        $entityKey = self::ENTITY_TYPES[(string) $attribute->getEntityType()->getEntityTypeCode()] ?? null;
        if ($entityKey === null || !$attribute->getIsRequired() || ($value !== null && $value !== '' && $value !== [] && $value !== false)) {
            return $proceed($value);
        }
        $code = (string) $attribute->getAttributeCode();
        $attributes = $entityKey === EntityDefinitions::CUSTOMER
            ? $this->customerAttributes->getUserDefined()
            : $this->addressAttributes->getUserDefined();
        if (!isset($attributes[$code]) || $this->isVisible($subject, $entityKey, $attributes, $code)) {
            return $proceed($value);
        }

        $saved = $this->requiredFlag->relax($attribute);
        try {
            return $proceed($value);
        } finally {
            $this->requiredFlag->restore($attribute, $saved);
        }
    }

    /**
     * Whether the attribute is visible for the submitted values.
     *
     * @param AbstractData $subject
     * @param string $entityKey
     * @param array<string,\Magento\Eav\Model\Entity\Attribute\AbstractAttribute> $attributes the user-defined attributes of the entity
     * @param string $code
     * @return bool
     */
    private function isVisible(AbstractData $subject, string $entityKey, array $attributes, string $code): bool
    {
        $data = (array) $subject->getExtractedData();
        $entity = $subject->getEntity();
        $groupId = null;
        // getEntity() throws without an entity, so there is always a model here
        $data += (array) $entity->getData();
        try {
            // a customer has its own group; an address belongs to a customer
            $customer = $entityKey === EntityDefinitions::CUSTOMER
                ? $entity
                : (method_exists($entity, 'getCustomer') ? $entity->getCustomer() : null);
            $group = is_object($customer) && method_exists($customer, 'getGroupId') ? $customer->getGroupId() : null;
            $groupId = $group !== null ? (int) $group : null;
        } catch (\Throwable) {
            $groupId = null;
        }

        $values = [];
        foreach ($attributes as $attributeCode => $userDefined) {
            $values[$attributeCode] = $this->normalizer->normalizeForInput((string) $userDefined->getFrontendInput(), $data[$attributeCode] ?? null);
        }
        return in_array($code, $this->visibility->getVisibleCodes($entityKey, array_keys($values), $values, $groupId), true);
    }
}
