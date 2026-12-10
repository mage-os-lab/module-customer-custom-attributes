/**
 * Copyright (c) Yuriy Boyko <info@yuriy-boyko.com>
 * Licensed under the Open Software License version 3.0
 *
 * Luma checkout: shows and hides the custom address attributes of the shipping and billing address forms by the
 * dependency rules and the customer group restriction (Plugin\LumaCheckoutAddressFields adds this component).
 * Same rules as Service\VisibilityResolver on the server and form/visibility.phtml in the account forms: an attribute
 * without rules is visible; one with rules is visible when a rule matches a visible parent that has the option (rules
 * nest); a group restriction hides it from other customer groups. A hidden field is disabled (so it is not validated)
 * and emptied (the server does not keep the value of a hidden attribute either). In the first moments after a form appears
 * the emptying waits until the values stop changing: after a reload the checkout restores the typed values field by field,
 * and a dependent field that is restored before its parent must not be emptied in between. Later it is emptied at once.
 */
define([
    'uiComponent',
    'uiRegistry'
], function (Component, registry) {
    'use strict';

    return Component.extend({
        defaults: {
            codes: [],
            rules: [],
            restrictions: {},
            groupId: null,
            fieldsets: [],
            clearDelay: 400,
            settleTime: 3000
        },

        /** @inheritdoc */
        initialize: function () {
            this._super();
            this.fieldsets.forEach(this.watchFieldset, this);

            return this;
        },

        /**
         * Waits for the fields of one address form and applies the rules whenever one of their values changes.
         *
         * @param {String} fieldset registry name of the address form's fieldset
         */
        watchFieldset: function (fieldset) {
            var fields = {},
                waiting = this.codes.length,
                timer = null,
                started = null,
                self = this,
                update = function () {
                    self.apply(fields);
                    clearTimeout(timer);
                    started = started || Date.now();

                    if (Date.now() - started > self.settleTime) {
                        self.clearHidden(fields);

                        return;
                    }
                    timer = setTimeout(function () {
                        self.clearHidden(fields);
                    }, self.clearDelay);
                };

            this.codes.forEach(function (code) {
                registry.get(fieldset + '.' + code, function (field) {
                    fields[code] = field;
                    field.value.subscribe(function () {
                        if (!waiting) {
                            update();
                        }
                    });
                    waiting--;

                    // only once every field of the form is there: a parent registered later must not hide (and empty)
                    // a dependent field with a default value
                    if (!waiting) {
                        update();
                    }
                });
            });
        },

        /**
         * @param {Object} field
         * @returns {String[]} the selected option IDs (or the text) of a field
         */
        valuesOf: function (field) {
            var value = field ? field.value() : '';

            if (Array.isArray(value)) {
                return value.filter(function (item) {
                    return item !== '' && item !== null && item !== undefined;
                }).map(String);
            }

            return value === '' || value === null || value === undefined ? [] : String(value).split(',');
        },

        /**
         * @param {Object} fields the fields of one address form by attribute code
         * @returns {Object} visible attribute codes
         */
        resolve: function (fields) {
            var codes = this.codes,
                restrictions = this.restrictions || {},
                groupId = this.groupId,
                allowed = {},
                byDependent = {},
                visible = {},
                changed,
                self = this;

            codes.forEach(function (code) {
                var groups = restrictions[code] || [];

                allowed[code] = groups.length === 0 || groupId !== null && groups.indexOf(groupId) !== -1;
            });
            this.rules.forEach(function (rule) {
                if (codes.indexOf(rule.parent) !== -1 && codes.indexOf(rule.dependent) !== -1) {
                    (byDependent[rule.dependent] = byDependent[rule.dependent] || []).push(rule);
                }
            });
            codes.forEach(function (code) {
                if (allowed[code] && !byDependent[code]) {
                    visible[code] = true;
                }
            });

            do {
                changed = false;
                Object.keys(byDependent).forEach(function (dependent) {
                    if (visible[dependent] || !allowed[dependent]) {
                        return;
                    }
                    byDependent[dependent].some(function (rule) {
                        if (visible[rule.parent] && self.valuesOf(fields[rule.parent]).indexOf(String(rule.option)) !== -1) {
                            visible[dependent] = true;
                            changed = true;

                            return true;
                        }

                        return false;
                    });
                });
            } while (changed);

            return visible;
        },

        /**
         * @param {Object} fields the fields of one address form by attribute code
         */
        apply: function (fields) {
            var visible = this.resolve(fields);

            Object.keys(fields).forEach(function (code) {
                var field = fields[code],
                    show = !!visible[code];

                if (field.visible() !== show) {
                    field.visible(show);
                }
                if (field.disabled() === show) {
                    field.disabled(!show);
                }
            });
        },

        /**
         * Empties the fields the rules hide (after the values have settled, see the top of the file).
         *
         * @param {Object} fields the fields of one address form by attribute code
         */
        clearHidden: function (fields) {
            var visible = this.resolve(fields),
                self = this;

            Object.keys(fields).forEach(function (code) {
                if (!visible[code] && self.valuesOf(fields[code]).length) {
                    fields[code].clear();
                }
            });
        }
    });
});
