<?php
/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 */
declare(strict_types=1);

namespace MageOS\CustomerCustomAttributes\Api\Data;

/**
 * A custom attribute value of an order address as it was ordered: code, label, input type, raw value and the readable
 * value. Exposed through the extension attributes "custom_attribute_values" of the order address and "customer_attribute_values"
 * of the order.
 *
 * The setters exist so that an order or order address read through the Web API can be sent back as it was read (the Web API
 * builds its input objects with setters). Values set this way are not saved: the snapshot is written when the order is placed
 * and changed only by the admin Edit Order Address form.
 *
 * @api
 */
interface AddressAttributeValueInterface
{
    /**
     * Get the attribute code.
     *
     * @return string
     */
    public function getAttributeCode();

    /**
     * Get the attribute label.
     *
     * @return string|null
     */
    public function getAttributeLabel();

    /**
     * Get the input type of the attribute.
     *
     * @return string|null
     */
    public function getInputType();

    /**
     * Get the stored value.
     *
     * @return string|null
     */
    public function getValue();

    /**
     * Get the value as it is shown.
     *
     * @return string|null
     */
    public function getValueLabel();

    /**
     * Set the attribute code.
     *
     * @param string $attributeCode
     * @return $this
     */
    public function setAttributeCode($attributeCode);

    /**
     * Set the attribute label.
     *
     * @param string|null $attributeLabel
     * @return $this
     */
    public function setAttributeLabel($attributeLabel);

    /**
     * Set the input type of the attribute.
     *
     * @param string|null $inputType
     * @return $this
     */
    public function setInputType($inputType);

    /**
     * Set the stored value.
     *
     * @param string|null $value
     * @return $this
     */
    public function setValue($value);

    /**
     * Set the value as it is shown.
     *
     * @param string|null $valueLabel
     * @return $this
     */
    public function setValueLabel($valueLabel);
}
