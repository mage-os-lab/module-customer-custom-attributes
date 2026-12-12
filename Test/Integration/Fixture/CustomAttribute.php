<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Test\Integration\Fixture;

use MageOS\CustomerCustomAttributes\Model\Attribute\EntityContext;
use MageOS\CustomerCustomAttributes\Model\Attribute\FormProcessor;
use Magento\Customer\Model\Attribute;
use Magento\Customer\Model\AttributeFactory;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\DataObject;
use Magento\Framework\ObjectManagerInterface;
use Magento\TestFramework\Fixture\DataFixtureInterface;
use RuntimeException;

/**
 * A text attribute as the admin form creates it. List it before the cart and customer fixtures: the attribute must exist
 * before anything has read the list of attributes. The test's database transaction removes it.
 *
 * Data: entity ("customer" or "address"), code, label, forms (list), required (bool, optional).
 */
class CustomAttribute implements DataFixtureInterface
{
    /**
     * CustomAttribute constructor.
     *
     * @param ObjectManagerInterface $objectManager
     * @param RequestInterface $request
     * @param FormProcessor $formProcessor
     * @param AttributeFactory $attributeFactory
     * @param EavConfig $eavConfig
     */
    public function __construct(
        private readonly ObjectManagerInterface $objectManager,
        private readonly RequestInterface $request,
        private readonly FormProcessor $formProcessor,
        private readonly AttributeFactory $attributeFactory,
        private readonly EavConfig $eavConfig
    ) {
    }

    /**
     * Create the attribute.
     *
     * @param array<string,mixed> $data
     * @return DataObject|null
     */
    public function apply(array $data = []): ?DataObject
    {
        // The module's context reads the entity from the request, like the admin form sends it.
        $this->request->setParams([EntityContext::REQUEST_PARAM => $data['entity']]);
        $result = $this->formProcessor->process(
            $this->objectManager->create(EntityContext::class),
            [
                'attribute_code' => $data['code'],
                'frontend_input' => 'text',
                'frontend_label' => [0 => $data['label']],
                'is_required' => (int) ($data['required'] ?? false),
                'sort_order' => 100,
                'used_in_forms' => $data['forms'],
            ],
            null
        );
        if ($result['errors'] !== []) {
            throw new RuntimeException($data['code'] . ': ' . implode(' ', $result['errors']));
        }

        /** @var Attribute $attribute */
        $attribute = $this->attributeFactory->create();
        $attribute->addData($result['data']);
        $attribute->save();
        $this->eavConfig->clear();

        return $attribute;
    }
}
