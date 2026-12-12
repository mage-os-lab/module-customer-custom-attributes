<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Model;

use Magento\Customer\Api\AddressMetadataInterface;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Eav\Model\Entity\Attribute\AbstractAttribute;
use Magento\Framework\ObjectManager\ResetAfterRequestInterface;

/**
 * The user-defined customer address attributes (code => EAV attribute), memoised per request.
 */
class AddressAttributeProvider implements ResetAfterRequestInterface
{
    /** @var array<string, AbstractAttribute>|null */
    private ?array $attributes = null;

    /**
     * AddressAttributeProvider constructor.
     *
     * @param EavConfig $eavConfig
     */
    public function __construct(private readonly EavConfig $eavConfig)
    {
    }

    /**
     * Get the user-defined address attributes by code.
     *
     * @return array<string, AbstractAttribute>
     */
    public function getUserDefined(): array
    {
        if ($this->attributes === null) {
            $this->attributes = [];
            foreach ($this->eavConfig->getEntityAttributes(AddressMetadataInterface::ENTITY_TYPE_ADDRESS) as $code => $attribute) {
                if ($attribute->getIsUserDefined()) {
                    $this->attributes[(string) $code] = $attribute;
                }
            }
        }
        return $this->attributes;
    }

    /**
     * Get the ids of the address attributes by code.
     *
     * @return array<string, int> code => attribute id
     */
    public function getIdsByCode(): array
    {
        $ids = [];
        foreach ($this->getUserDefined() as $code => $attribute) {
            $ids[$code] = (int) $attribute->getAttributeId();
        }
        return $ids;
    }

    /**
     * Forget what was cached during the request.
     */
    public function _resetState(): void
    {
        $this->attributes = null;
    }
}
