<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Model\Attribute;

use MageOS\CustomerCustomAttributes\Service\AttributeCodeValidator;
use MageOS\CustomerCustomAttributes\Service\EntityDefinitions;
use Magento\Framework\App\ResourceConnection;

/**
 * Codes a new attribute may not use: the column names of the tables whose objects carry the attribute values as data
 * keys (customer / address entity, quote, order), and for customer attributes also the codes that would become a customer_*
 * column of the quote or the order (note -> customer_note).
 */
class ReservedCodeProvider
{
    /** table => connection name */
    private const TABLES = [
        EntityDefinitions::CUSTOMER => [
            'customer_entity' => ResourceConnection::DEFAULT_CONNECTION,
            'quote' => 'checkout',
            'sales_order' => 'sales',
        ],
        EntityDefinitions::ADDRESS => [
            'customer_address_entity' => ResourceConnection::DEFAULT_CONNECTION,
            'quote_address' => 'checkout',
            'sales_order_address' => 'sales',
        ],
    ];

    /** entity => [table => column prefix]: the quote and the order carry customer values as customer_<code> */
    private const PREFIXED = [
        EntityDefinitions::CUSTOMER => ['quote' => 'customer_', 'sales_order' => 'customer_'],
    ];

    private const ALWAYS = ['id', 'entity_id', 'entity_type_id', 'attribute_set_id', 'increment_id', 'custom_attributes', 'extension_attributes'];

    /** @var array<string, string[]> */
    private array $cache = [];

    /**
     * ReservedCodeProvider constructor.
     *
     * @param ResourceConnection $resource
     * @param AttributeCodeValidator $codeValidator
     */
    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly AttributeCodeValidator $codeValidator
    ) {
    }

    /**
     * Get the attribute codes that are already taken in an area.
     *
     * @param string $entityKey
     * @return string[]
     */
    public function get(string $entityKey): array
    {
        if (!isset($this->cache[$entityKey])) {
            $parts = [self::ALWAYS];
            foreach (self::TABLES[$entityKey] ?? [] as $table => $connectionName) {
                $connection = $this->resource->getConnection($connectionName);
                $columns = array_keys($connection->describeTable($this->resource->getTableName($table, $connectionName)));
                $parts[] = $columns;
                $prefix = self::PREFIXED[$entityKey][$table] ?? '';
                if ($prefix !== '') {
                    $parts[] = $this->codeValidator->prefixedColumnCodes($columns, $prefix);
                }
            }
            $this->cache[$entityKey] = array_values(array_unique(array_merge(...$parts)));
        }
        return $this->cache[$entityKey];
    }
}
