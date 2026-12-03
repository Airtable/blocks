/** @module @airtable/blocks/interface/ui: useDefineCustomProperties */ /** */
import {useEffect, useRef, useState} from 'react';
import {type InterfaceSdkMode} from '../../sdk_mode';
import {useSdk} from '../../shared/ui/sdk_context';
import useGlobalConfig from '../../shared/ui/use_global_config';
import useWatchable from '../../shared/ui/use_watchable';
import {invariant} from '../../shared/error_utils';
import {type FieldId} from '../../shared/types/hyper_ids';
import {type Table} from '../models/table';
import {type Field} from '../models/field';
import {type FieldConfig} from '../models/models';
import {type Base} from '../models/base';
import {
    type BlockPageElementCustomProperty,
    convertBlockPageElementCustomPropertyToBlockInstallationPageElementCustomPropertyForAirtableInterface,
    getCustomPropertyValue,
} from './use_custom_properties';

/**
 * The options for a single custom property, passed to the `define` function from
 * {@link useDefineCustomProperties}.
 *
 * ```
 * type DefineCustomPropertyOptions = {key: string; label: string} & (
 *   | {type: 'boolean'; defaultValue: boolean}
 *   | {type: 'string'; defaultValue?: string}
 *   | {
 *       type: 'enum';
 *       possibleValues: Array<{value: string; label: string}>;
 *       defaultValue?: string;
 *     }
 *   | {
 *       type: 'field';
 *       table: Table | null; // If null, the property is hidden from the properties panel.
 *       shouldFieldBeAllowed?: (field: {id: FieldId; config: FieldConfig}) => boolean; // If not provided, all fields in the table will be shown in the dropdown.
 *       defaultValue?: Field;
 *     }
 *   | {
 *       type: 'table';
 *       defaultValue?: Table;
 *     }
 * );
 * ```
 */
export type DefineCustomPropertyOptions = {key: string; label: string} & (
    | {type: 'boolean'; defaultValue: boolean}
    | {type: 'string'; defaultValue?: string}
    | {
          type: 'enum';
          possibleValues: Array<{value: string; label: string}>;
          defaultValue?: string;
      }
    | {
          type: 'field';
          /** The table to pick a field from. If `null`, the property is hidden from the properties panel. */
          table: Table | null;
          /** If provided, it will be used to filter the fields in the dropdown. */
          shouldFieldBeAllowed?: (field: {id: FieldId; config: FieldConfig}) => boolean;
          defaultValue?: Field;
      }
    | {
          type: 'table';
          defaultValue?: Table;
      }
);

/**
 * The options for one property type. Hidden from the docs, but not `@internal`: it appears in
 * DefineCustomPropertyFunction's public signatures, and `--stripInternal` would drop it from the
 * emitted .d.ts.
 *
 * @hidden
 */
type DefineCustomPropertyOptionsOfType<TypeT extends DefineCustomPropertyOptions['type']> = Extract<
    DefineCustomPropertyOptions,
    {type: TypeT}
>;

/**
 * The `define` function passed to the {@link useDefineCustomProperties} callback. Each call defines
 * one custom property and returns its current value from {@link GlobalConfig}. If nothing is
 * stored, or the stored value is no longer valid (e.g. its table was deleted, or it's not one of an
 * enum's `possibleValues`), it returns `defaultValue`, or `null` if there's no default.
 *
 * Calls run in order during render, so a property can depend on the value returned by an earlier
 * `define` call. A property whose `define` call is skipped (e.g. inside an `if`) is hidden from the
 * properties panel.
 */
export interface DefineCustomPropertyFunction {
    /** Defines a `boolean` property. `defaultValue` is required, so the result is never `null`. */
    (options: DefineCustomPropertyOptionsOfType<'boolean'>): boolean;
    /** Defines a `string` property. With a `defaultValue`, the result is never `null`. */
    (options: DefineCustomPropertyOptionsOfType<'string'> & {defaultValue: string}): string;
    /** Defines a `string` property. */
    (options: DefineCustomPropertyOptionsOfType<'string'>): string | null;
    /** Defines an `enum` property. With a `defaultValue`, the result is never `null`. */
    (options: DefineCustomPropertyOptionsOfType<'enum'> & {defaultValue: string}): string;
    /** Defines an `enum` property. */
    (options: DefineCustomPropertyOptionsOfType<'enum'>): string | null;
    /**
     * Defines a `field` property. If `table` is `null`, the property is hidden from the properties
     * panel and the result is `null`. That makes it easy to show a field picker only once a table
     * has been picked. The result is also `null` (or `defaultValue`) if the stored field doesn't
     * pass `shouldFieldBeAllowed`.
     */
    (options: DefineCustomPropertyOptionsOfType<'field'>): Field | null;
    /** Defines a `table` property. With a `defaultValue`, the result is never `null`. */
    (options: DefineCustomPropertyOptionsOfType<'table'> & {defaultValue: Table}): Table;
    /** Defines a `table` property. */
    (options: DefineCustomPropertyOptionsOfType<'table'>): Table | null;
    /**
     * Accepts options typed as the whole {@link DefineCustomPropertyOptions} union. This signature
     * is listed last so that TypeScript reports mistakes against the union, which gives the
     * clearest error messages (e.g. "Did you mean 'string'?").
     */
    (options: DefineCustomPropertyOptions): boolean | string | Field | Table | null;
}

/**
 * The return value of {@link useDefineCustomProperties}.
 */
interface UseDefineCustomPropertiesResult<T> {
    /** The value returned by your callback on this render. */
    value: T;
    /**
     * An object with an `error` property if there was an error setting the custom properties.
     * This usually means there's a bug in a property's options. Once set, the properties panel
     * stops receiving updates, but `value` is still computed on every render.
     */
    errorState: {error: Error} | null;
}

/**
 * A hook for integrating configuration settings for your block with the Interface Designer
 * properties panel, including settings that depend on each other's values. Under the hood, this
 * uses {@link GlobalConfig} to store the custom property values.
 *
 * Pass a callback that receives the {@link Base} and a `define` function. Call `define` once per
 * property; it immediately returns the property's current value, so a later property can use the
 * value of an earlier one (e.g. a field picker for the table chosen in a table picker). Skipping a
 * `define` call hides that property from the properties panel.
 *
 * The callback runs on every render, so it can be written inline and can read props and state. It
 * doesn't need a stable identity. It must call `define` synchronously, and at most once per `key`.
 *
 * Returns an object with:
 * - `value`: the value returned by your callback.
 * - `errorState`: an object with an `error` property if there was an error setting the custom
 *   properties.
 *
 * If your properties don't depend on each other, {@link useCustomProperties} also works.
 *
 * @param defineCustomProperties A function that calls `define` for each custom property and
 * returns whatever your block needs from them. It receives an instance of {@link Base} and the
 * `define` function as arguments.
 *
 * @example
 * ```js
 * import {useDefineCustomProperties} from '@airtable/blocks/interface/ui';
 *
 * function MyApp() {
 *     const {value, errorState} = useDefineCustomProperties((base, define) => {
 *         const table = define({type: 'table', key: 'table', label: 'Table', defaultValue: base.tables[0]});
 *         const isNumberField = (field: {id: FieldId, config: FieldConfig}) => field.config.type === FieldType.NUMBER;
 *         const xAxis = define({type: 'field', key: 'xAxis', label: 'X-axis', table, shouldFieldBeAllowed: isNumberField});
 *         const showLegend = define({type: 'boolean', key: 'showLegend', label: 'Show legend', defaultValue: true});
 *         // Only shown in the properties panel when the legend is on.
 *         const legendTitle = showLegend ? define({type: 'string', key: 'legendTitle', label: 'Legend title'}) : null;
 *         return {table, xAxis, showLegend, legendTitle};
 *     });
 *
 *     if (errorState) {
 *         return <div>Error: {errorState.error.message}</div>;
 *     }
 *     const {table, xAxis, showLegend, legendTitle} = value;
 * }
 * ```
 * @docsPath UI/hooks/useDefineCustomProperties
 * @hook
 */
export function useDefineCustomProperties<T>(
    defineCustomProperties: (base: Base, define: DefineCustomPropertyFunction) => T,
): UseDefineCustomPropertiesResult<T> {
    const sdk = useSdk<InterfaceSdkMode>();
    const base = sdk.base;
    const globalConfig = useGlobalConfig();
    useWatchable(base, ['schema']);
    const [errorState, setErrorState] = useState<{error: Error} | null>(null);

    const definitions: Array<BlockPageElementCustomProperty> = [];
    const definedKeys = new Set<string>();
    let isCallbackRunning = true;
    const defineImpl = (options: DefineCustomPropertyOptions): unknown => {
        invariant(
            isCallbackRunning,
            'useDefineCustomProperties: define() must be called synchronously inside the callback, but was called with key "%s" after the callback returned',
            options.key,
        );
        invariant(
            !definedKeys.has(options.key),
            'useDefineCustomProperties: define() was called more than once with key "%s"',
            options.key,
        );
        definedKeys.add(options.key);

        if (options.type === 'field' && options.table === null) {
            return null;
        }
        const property = options as BlockPageElementCustomProperty;
        definitions.push(property);
        return getCustomPropertyValue(base, globalConfig, property);
    };
    const define = defineImpl as unknown as DefineCustomPropertyFunction;

    let value: T;
    try {
        value = defineCustomProperties(base, define);
    } finally {
        isCallbackRunning = false;
    }

    const allTableDataForEditModeConfiguration = base._getAllTableDataForEditModeConfiguration();
    const customPropertiesForAirtableInterface = useJsonIdentity(
        definitions.map((property) =>
            convertBlockPageElementCustomPropertyToBlockInstallationPageElementCustomPropertyForAirtableInterface(
                allTableDataForEditModeConfiguration,
                (fieldData, fieldNamesById) =>
                    sdk.__airtableInterface.fieldTypeProvider.getConfig(
                        sdk.__appInterface,
                        fieldData,
                        fieldNamesById,
                    ),
                property,
            ),
        ),
    );

    const hasError = errorState !== null;
    useEffect(() => {
        if (hasError) {
            return;
        }
        sdk.setCustomPropertiesAsync(customPropertiesForAirtableInterface).catch((error) => {
            setErrorState({error});
        });
    }, [sdk, customPropertiesForAirtableInterface, hasError]);

    return {value, errorState};
}

/**
 * Returns the same instance for as long as `value` serializes to the same JSON, so a value that's
 * rebuilt on every render can be used as a hook dependency. `value` must be JSON-serializable.
 *
 * @internal
 */
function useJsonIdentity<T>(value: T): T {
    const signature = JSON.stringify(value);
    const ref = useRef({signature, value});
    if (ref.current.signature !== signature) {
        ref.current = {signature, value};
    }
    return ref.current.value;
}
