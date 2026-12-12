<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Model\Attribute;

use MageOS\CustomerCustomAttributes\Service\EntityDefinitions;
use Magento\Customer\Model\ResourceModel\Address\Attribute\CollectionFactory as AddressCollectionFactory;
use Magento\Customer\Model\ResourceModel\Attribute\Collection;
use Magento\Customer\Model\ResourceModel\Attribute\CollectionFactory as CustomerCollectionFactory;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Eav\Model\Entity\Type;
use Magento\Framework\App\RequestInterface;

/**
 * The attribute area (customer or customer address) the current admin request works on, taken from the `entity`
 * request parameter. Knows its labels, ACL resource, EAV entity type, forms and attribute collection.
 */
class EntityContext
{
    public const REQUEST_PARAM = 'entity';

    /**
     * EntityContext constructor.
     *
     * @param RequestInterface $request
     * @param EntityDefinitions $definitions
     * @param CustomerCollectionFactory $customerCollectionFactory
     * @param AddressCollectionFactory $addressCollectionFactory
     * @param EavConfig $eavConfig
     */
    public function __construct(
        private readonly RequestInterface $request,
        private readonly EntityDefinitions $definitions,
        private readonly CustomerCollectionFactory $customerCollectionFactory,
        private readonly AddressCollectionFactory $addressCollectionFactory,
        private readonly EavConfig $eavConfig
    ) {
    }

    /**
     * Get the area of the request: customer or address.
     *
     * @return string
     */
    public function getKey(): string
    {
        return $this->definitions->resolveKey((string) $this->request->getParam(self::REQUEST_PARAM));
    }

    /**
     * Get the EAV entity type code of the area.
     *
     * @return string
     */
    public function getEntityTypeCode(): string
    {
        return $this->definitions->get($this->getKey())['eav_entity_type'];
    }

    /**
     * Get the EAV entity type of the area.
     *
     * @return Type
     */
    public function getEntityType(): Type
    {
        return $this->eavConfig->getEntityType($this->getEntityTypeCode());
    }

    /**
     * Get the name of one attribute of the area.
     *
     * @return string
     */
    public function getLabel(): string
    {
        return (string) __($this->definitions->get($this->getKey())['label']);
    }

    /**
     * Get the name of the attributes of the area.
     *
     * @return string
     */
    public function getPluralLabel(): string
    {
        return (string) __($this->definitions->get($this->getKey())['plural_label']);
    }

    /**
     * Get the ACL resource of the area.
     *
     * @return string
     */
    public function getAclResource(): string
    {
        return $this->definitions->get($this->getKey())['acl'];
    }

    /**
     * Get the menu item of the area.
     *
     * @return string
     */
    public function getMenuId(): string
    {
        return $this->definitions->get($this->getKey())['menu'];
    }

    /**
     * Get the longest attribute code the area allows.
     *
     * @return int
     */
    public function getMaxCodeLength(): int
    {
        return $this->definitions->get($this->getKey())['max_code_length'];
    }

    /**
     * Get the storefront forms that can be chosen for an attribute.
     *
     * @return array<string, string> form code => translated label
     */
    public function getOptionalForms(): array
    {
        $forms = [];
        foreach ($this->definitions->get($this->getKey())['optional_forms'] as $code => $label) {
            $forms[$code] = (string) __($label);
        }
        return $forms;
    }

    /**
     * Get the forms to store for the selected ones.
     *
     * @param string[] $selected
     * @param string[] $stored
     * @return string[]
     */
    public function resolveForms(array $selected, array $stored = []): array
    {
        return $this->definitions->resolveForms($this->getKey(), $selected, $stored);
    }

    /**
     * Create an attribute collection of the area.
     *
     * @return Collection
     */
    public function createCollection(): Collection
    {
        return $this->getKey() === EntityDefinitions::ADDRESS
            ? $this->addressCollectionFactory->create()
            : $this->customerCollectionFactory->create();
    }
}
