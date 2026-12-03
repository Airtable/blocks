import React from 'react';
import {act, render, renderHook} from '@testing-library/react';
import {
    useDefineCustomProperties,
    type DefineCustomPropertyFunction,
} from '../../../src/interface/ui/use_define_custom_properties';

import {MockAirtableInterface} from '../airtable_interface_mocks/mock_airtable_interface';
import {InterfaceBlockSdk} from '../../../src/interface/sdk';
import {BlockWrapper} from '../../../src/interface/ui/block_wrapper';
import {type Table} from '../../../src/interface/models/table';
import {type Field} from '../../../src/interface/models/field';
import {FieldType} from '../../../src/shared/types/field_core';
import {BlockInstallationPageElementCustomPropertyTypeForAirtableInterface as PropType} from '../../../src/interface/types/airtable_interface';

class ErrorBoundary extends React.Component<{children: React.ReactNode}, {error: Error | null}> {
    state = {error: null as Error | null};
    static getDerivedStateFromError(error: Error) {
        return {error};
    }
    render() {
        if (this.state.error) {
            return <span>error: {this.state.error.message}</span>;
        }
        return this.props.children;
    }
}

const mockAirtableInterface = MockAirtableInterface.projectTrackerExample();
jest.mock('../../../src/injected/airtable_interface', () => ({
    __esModule: true,
    default: () => mockAirtableInterface,
}));

describe('useDefineCustomProperties', () => {
    let sdk: InterfaceBlockSdk;
    let designProjects: Table;
    let tasks: Table;
    let nameField: Field;
    let dueDateField: Field;

    const createSdk = () => {
        sdk = new InterfaceBlockSdk(mockAirtableInterface);
        designProjects = sdk.base.getTableByName('Design projects');
        tasks = sdk.base.getTableByName('Tasks');
        nameField = designProjects.getFieldByName('Name');
        dueDateField = designProjects.getFieldByName('Due date');
    };

    beforeEach(() => {
        createSdk();
    });

    afterEach(() => {
        mockAirtableInterface.reset();
    });

    const wrapper = ({children}: {children: React.ReactNode}) => (
        <BlockWrapper sdk={sdk}>{children}</BlockWrapper>
    );

    const getLastPayload = () => {
        const {calls} = mockAirtableInterface.setCustomPropertiesAsync.mock;
        return calls[calls.length - 1][0];
    };

    const setGlobalConfigValueAsync = async (key: string, value: unknown) => {
        await act(async () => {
            const globalConfig = sdk.globalConfig as unknown as {
                _kvStore: {[key: string]: unknown};
                _onChange: (key: string) => void;
            };
            globalConfig._kvStore = {...globalConfig._kvStore, [key]: value};
            globalConfig._onChange(key);
            globalConfig._onChange('*');
        });
    };

    const triggerSchemaChangeAsync = async () => {
        await act(async () => {
            (sdk.base as unknown as {_onChange: (key: string) => void})._onChange('schema');
        });
    };

    const flushPromisesAsync = async () => {
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    };

    describe('resolving values', () => {
        it('returns the stored value for each property type', async () => {
            await setGlobalConfigValueAsync('showLegend', false);
            await setGlobalConfigValueAsync('title', 'My chart');
            await setGlobalConfigValueAsync('color', 'blue');
            await setGlobalConfigValueAsync('table', designProjects.id);
            await setGlobalConfigValueAsync('field', nameField.id);

            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        const showLegend = define({
                            type: 'boolean',
                            key: 'showLegend',
                            label: 'Show legend',
                            defaultValue: true,
                        });
                        const title = define({type: 'string', key: 'title', label: 'Title'});
                        const color = define({
                            type: 'enum',
                            key: 'color',
                            label: 'Color',
                            possibleValues: [
                                {value: 'red', label: 'Red'},
                                {value: 'blue', label: 'Blue'},
                            ],
                        });
                        const table = define({type: 'table', key: 'table', label: 'Table'});
                        const field = define({type: 'field', key: 'field', label: 'Field', table});
                        return {showLegend, title, color, table, field};
                    }),
                {wrapper},
            );

            const {showLegend, title, color, table, field} = result.current.value;
            expect(showLegend).toBe(false);
            expect(title).toBe('My chart');
            expect(color).toBe('blue');
            expect(table).toBe(designProjects);
            expect(field).toBe(nameField);
            expect(result.current.errorState).toBeNull();
        });

        it('returns defaultValue, or null if there is none, when nothing is stored', () => {
            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) => ({
                        showLegend: define({
                            type: 'boolean',
                            key: 'showLegend',
                            label: 'Show legend',
                            defaultValue: true,
                        }),
                        title: define({
                            type: 'string',
                            key: 'title',
                            label: 'Title',
                            defaultValue: 'Untitled',
                        }),
                        subtitle: define({type: 'string', key: 'subtitle', label: 'Subtitle'}),
                        color: define({
                            type: 'enum',
                            key: 'color',
                            label: 'Color',
                            possibleValues: [{value: 'red', label: 'Red'}],
                            defaultValue: 'red',
                        }),
                        size: define({
                            type: 'enum',
                            key: 'size',
                            label: 'Size',
                            possibleValues: [{value: 'small', label: 'Small'}],
                        }),
                        table: define({
                            type: 'table',
                            key: 'table',
                            label: 'Table',
                            defaultValue: designProjects,
                        }),
                        otherTable: define({type: 'table', key: 'otherTable', label: 'Other'}),
                        field: define({
                            type: 'field',
                            key: 'field',
                            label: 'Field',
                            table: designProjects,
                            defaultValue: nameField,
                        }),
                        otherField: define({
                            type: 'field',
                            key: 'otherField',
                            label: 'Other field',
                            table: designProjects,
                        }),
                    })),
                {wrapper},
            );

            expect(result.current.value).toEqual({
                showLegend: true,
                title: 'Untitled',
                subtitle: null,
                color: 'red',
                size: null,
                table: designProjects,
                otherTable: null,
                field: nameField,
                otherField: null,
            });
        });

        it('falls back to defaultValue, or null, when the stored value is no longer valid', async () => {
            await setGlobalConfigValueAsync('showLegend', 'not a boolean');
            await setGlobalConfigValueAsync('title', 42);
            await setGlobalConfigValueAsync('color', 'green'); 
            await setGlobalConfigValueAsync('table', 'tblDoesNotExist');
            await setGlobalConfigValueAsync('field', 'fldDoesNotExist');

            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) => ({
                        showLegend: define({
                            type: 'boolean',
                            key: 'showLegend',
                            label: 'Show legend',
                            defaultValue: true,
                        }),
                        title: define({type: 'string', key: 'title', label: 'Title'}),
                        color: define({
                            type: 'enum',
                            key: 'color',
                            label: 'Color',
                            possibleValues: [
                                {value: 'red', label: 'Red'},
                                {value: 'blue', label: 'Blue'},
                            ],
                            defaultValue: 'red',
                        }),
                        table: define({type: 'table', key: 'table', label: 'Table'}),
                        field: define({
                            type: 'field',
                            key: 'field',
                            label: 'Field',
                            table: designProjects,
                        }),
                    })),
                {wrapper},
            );

            expect(result.current.value).toEqual({
                showLegend: true,
                title: null,
                color: 'red',
                table: null,
                field: null,
            });
        });

        it('field: returns null when the stored field fails shouldFieldBeAllowed', async () => {
            await setGlobalConfigValueAsync('field', nameField.id);

            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) =>
                        define({
                            type: 'field',
                            key: 'field',
                            label: 'Due date',
                            table: designProjects,
                            shouldFieldBeAllowed: ({config}) => config.type === FieldType.DATE,
                        }),
                    ),
                {wrapper},
            );

            expect(result.current.value).toBeNull();

            await setGlobalConfigValueAsync('field', dueDateField.id);
            expect(result.current.value).toBe(dueDateField);
        });
    });

    describe('dependent and conditional properties', () => {
        it('field: returns null and is hidden from the properties panel when table is null', () => {
            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        const table = define({type: 'table', key: 'table', label: 'Table'});
                        const field = define({type: 'field', key: 'field', label: 'Field', table});
                        return {table, field};
                    }),
                {wrapper},
            );

            expect(result.current.value).toEqual({table: null, field: null});
            expect(getLastPayload().map((property) => property.key)).toEqual(['table']);
        });

        it('re-resolves a dependent field when the table it depends on changes', async () => {
            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        const table = define({type: 'table', key: 'table', label: 'Table'});
                        const field = define({type: 'field', key: 'field', label: 'Field', table});
                        return {table, field};
                    }),
                {wrapper},
            );

            await setGlobalConfigValueAsync('table', designProjects.id);
            expect(result.current.value.table).toBe(designProjects);
            expect(result.current.value.field).toBeNull();
            expect(getLastPayload()).toEqual([
                {key: 'table', label: 'Table', type: PropType.TABLE_ID, defaultValue: undefined},
                {
                    key: 'field',
                    label: 'Field',
                    type: PropType.FIELD_ID,
                    tableId: designProjects.id,
                    possibleValues: undefined,
                    defaultValue: undefined,
                },
            ]);

            await setGlobalConfigValueAsync('field', nameField.id);
            expect(result.current.value.field).toBe(nameField);

            await setGlobalConfigValueAsync('table', tasks.id);
            expect(result.current.value.table).toBe(tasks);
            expect(result.current.value.field).toBeNull();
            expect(getLastPayload()[1]).toEqual(
                expect.objectContaining({key: 'field', tableId: tasks.id}),
            );
        });

        it('hides a property whose define call is skipped, until the condition flips', async () => {
            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        const showLegend = define({
                            type: 'boolean',
                            key: 'showLegend',
                            label: 'Show legend',
                            defaultValue: false,
                        });
                        const legendTitle = showLegend
                            ? define({type: 'string', key: 'legendTitle', label: 'Legend title'})
                            : null;
                        const color = define({
                            type: 'enum',
                            key: 'color',
                            label: 'Color',
                            possibleValues: [{value: 'red', label: 'Red'}],
                        });
                        return {showLegend, legendTitle, color};
                    }),
                {wrapper},
            );

            const getLastPayloadKeys = () => getLastPayload().map((property) => property.key);
            expect(getLastPayloadKeys()).toEqual(['showLegend', 'color']);

            await setGlobalConfigValueAsync('showLegend', true);
            await setGlobalConfigValueAsync('legendTitle', 'Legend');
            expect(result.current.value.legendTitle).toBe('Legend');
            expect(getLastPayloadKeys()).toEqual(['showLegend', 'legendTitle', 'color']);

            await setGlobalConfigValueAsync('showLegend', false);
            expect(result.current.value.legendTitle).toBeNull();
            expect(getLastPayloadKeys()).toEqual(['showLegend', 'color']);
        });
    });

    describe('payload sent to the properties panel', () => {
        it('sends the converted definition for every property type', () => {
            renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        define({type: 'boolean', key: 'flag', label: 'Flag', defaultValue: true});
                        define({
                            type: 'string',
                            key: 'title',
                            label: 'Title',
                            defaultValue: 'Chart',
                        });
                        define({
                            type: 'enum',
                            key: 'color',
                            label: 'Color',
                            possibleValues: [{value: 'red', label: 'Red'}],
                            defaultValue: 'red',
                        });
                        define({
                            type: 'table',
                            key: 'table',
                            label: 'Table',
                            defaultValue: designProjects,
                        });
                        define({
                            type: 'field',
                            key: 'field',
                            label: 'Field',
                            table: designProjects,
                            defaultValue: nameField,
                        });
                    }),
                {wrapper},
            );

            expect(mockAirtableInterface.setCustomPropertiesAsync).toHaveBeenCalledTimes(1);
            expect(getLastPayload()).toEqual([
                {key: 'flag', label: 'Flag', type: PropType.BOOLEAN, defaultValue: true},
                {key: 'title', label: 'Title', type: PropType.STRING, defaultValue: 'Chart'},
                {
                    key: 'color',
                    label: 'Color',
                    type: PropType.ENUM,
                    possibleValues: [{value: 'red', label: 'Red'}],
                    defaultValue: 'red',
                },
                {
                    key: 'table',
                    label: 'Table',
                    type: PropType.TABLE_ID,
                    defaultValue: designProjects.id,
                },
                {
                    key: 'field',
                    label: 'Field',
                    type: PropType.FIELD_ID,
                    tableId: designProjects.id,
                    possibleValues: undefined,
                    defaultValue: nameField.id,
                },
            ]);
        });

        it('in edit mode, sends only the fields allowed by shouldFieldBeAllowed', () => {
            const baseData = mockAirtableInterface.sdkInitData.baseData;
            baseData.allTableDataForEditModeConfiguration = Object.fromEntries(
                Object.values(baseData.tablesById).map((table) => [
                    table.id,
                    {
                        id: table.id,
                        name: table.name,
                        primaryFieldId: table.primaryFieldId,
                        fieldsById: Object.fromEntries(
                            Object.values(table.fieldsById).map(({id, name, type, typeOptions}) => [
                                id,
                                {id, name, type, typeOptions},
                            ]),
                        ),
                    },
                ]),
            );
            createSdk();

            renderHook(
                () =>
                    useDefineCustomProperties((base, define) =>
                        define({
                            type: 'field',
                            key: 'field',
                            label: 'Due date',
                            table: designProjects,
                            shouldFieldBeAllowed: ({config}) => config.type === FieldType.DATE,
                        }),
                    ),
                {wrapper},
            );

            expect(getLastPayload()).toEqual([
                {
                    key: 'field',
                    label: 'Due date',
                    type: PropType.FIELD_ID,
                    tableId: designProjects.id,
                    possibleValues: ['fldPrjctDue', 'fldPrjctKickoff'],
                    defaultValue: undefined,
                },
            ]);
        });

        it('does not re-send the definitions when only values change', async () => {
            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) =>
                        define({type: 'boolean', key: 'flag', label: 'Flag', defaultValue: false}),
                    ),
                {wrapper},
            );
            expect(mockAirtableInterface.setCustomPropertiesAsync).toHaveBeenCalledTimes(1);

            await setGlobalConfigValueAsync('flag', true);

            expect(result.current.value).toBe(true);
            expect(mockAirtableInterface.setCustomPropertiesAsync).toHaveBeenCalledTimes(1);
        });

        it('re-sends the definitions right away when new props change them', () => {
            const {rerender} = renderHook(
                ({label}: {label: string}) =>
                    useDefineCustomProperties((base, define) =>
                        define({type: 'string', key: 'title', label}),
                    ),
                {wrapper, initialProps: {label: 'Title'}},
            );
            expect(getLastPayload()).toEqual([
                {key: 'title', label: 'Title', type: PropType.STRING, defaultValue: undefined},
            ]);

            rerender({label: 'Chart title'});

            expect(mockAirtableInterface.setCustomPropertiesAsync).toHaveBeenCalledTimes(2);
            expect(getLastPayload()).toEqual([
                {
                    key: 'title',
                    label: 'Chart title',
                    type: PropType.STRING,
                    defaultValue: undefined,
                },
            ]);
        });
    });

    describe('callback identity and lifecycle', () => {
        it('uses a new inline callback on every render without re-subscribing or re-sending', () => {
            const watchSpy = jest.spyOn(sdk.base, 'watch');
            const {result, rerender} = renderHook(
                ({renderCount}: {renderCount: number}) =>
                    useDefineCustomProperties((base, define) => ({
                        flag: define({
                            type: 'boolean',
                            key: 'flag',
                            label: 'Flag',
                            defaultValue: false,
                        }),
                        renderCount,
                    })),
                {wrapper, initialProps: {renderCount: 0}},
            );
            expect(watchSpy).toHaveBeenCalled();
            const watchCallCountAfterMount = watchSpy.mock.calls.length;

            rerender({renderCount: 1});
            rerender({renderCount: 2});

            expect(result.current.value).toEqual({flag: false, renderCount: 2});
            expect(watchSpy).toHaveBeenCalledTimes(watchCallCountAfterMount);
            expect(mockAirtableInterface.setCustomPropertiesAsync).toHaveBeenCalledTimes(1);
        });

        it('re-runs the callback when the base schema changes', async () => {
            let callCount = 0;
            renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        callCount++;
                        return define({
                            type: 'boolean',
                            key: 'flag',
                            label: 'Flag',
                            defaultValue: false,
                        });
                    }),
                {wrapper},
            );
            const callCountBeforeSchemaChange = callCount;

            await triggerSchemaChangeAsync();

            expect(callCount).toBeGreaterThan(callCountBeforeSchemaChange);
            expect(mockAirtableInterface.setCustomPropertiesAsync).toHaveBeenCalledTimes(1);
        });

        it('stops re-running the callback after unmount', async () => {
            let callCount = 0;
            const {unmount} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        callCount++;
                        return define({
                            type: 'boolean',
                            key: 'flag',
                            label: 'Flag',
                            defaultValue: false,
                        });
                    }),
                {wrapper},
            );

            unmount();
            const callCountAfterUnmount = callCount;
            await triggerSchemaChangeAsync();
            await setGlobalConfigValueAsync('flag', true);

            expect(callCount).toBe(callCountAfterUnmount);
        });
    });

    describe('errors', () => {
        it('surfaces setCustomPropertiesAsync errors via errorState and stops sending', async () => {
            const error = new Error('Invalid custom properties');
            mockAirtableInterface.setCustomPropertiesAsync.mockRejectedValueOnce(error);

            const {result} = renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        const showLegend = define({
                            type: 'boolean',
                            key: 'showLegend',
                            label: 'Show legend',
                            defaultValue: false,
                        });
                        if (showLegend) {
                            define({type: 'string', key: 'legendTitle', label: 'Legend title'});
                        }
                        return showLegend;
                    }),
                {wrapper},
            );
            await flushPromisesAsync();

            expect(result.current.errorState).toEqual({error});
            expect(result.current.value).toBe(false);

            await setGlobalConfigValueAsync('showLegend', true);
            expect(result.current.value).toBe(true);
            expect(mockAirtableInterface.setCustomPropertiesAsync).toHaveBeenCalledTimes(1);
        });

        it('throws if define is called more than once with the same key', async () => {
            const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

            const Component = () => {
                useDefineCustomProperties((base, define) => {
                    define({type: 'string', key: 'title', label: 'Title'});
                    define({type: 'string', key: 'title', label: 'Subtitle'});
                });
                return <div />;
            };

            let container: HTMLElement;
            await act(async () => {
                const result = render(
                    <BlockWrapper sdk={sdk}>
                        <ErrorBoundary>
                            <Component />
                        </ErrorBoundary>
                    </BlockWrapper>,
                );
                container = result.container;
            });

            expect(container!.textContent).toContain(
                'define() was called more than once with key "title"',
            );
            expect(mockAirtableInterface.setCustomPropertiesAsync).not.toHaveBeenCalled();

            consoleErrorSpy.mockRestore();
        });

        it('throws if define is called after the callback returns', () => {
            const saved: {define?: DefineCustomPropertyFunction} = {};
            renderHook(
                () =>
                    useDefineCustomProperties((base, define) => {
                        saved.define = define;
                    }),
                {wrapper},
            );

            expect(() =>
                saved.define!({type: 'boolean', key: 'late', label: 'Late', defaultValue: false}),
            ).toThrow(
                'define() must be called synchronously inside the callback, but was called with key "late" after the callback returned',
            );
        });
    });

    describe('types', () => {
        it('infers precise types for define results and the callback value (checked by tsc)', () => {
            expect(useTypeChecks).toBeInstanceOf(Function);
        });
    });
});

function useTypeChecks(table: Table, field: Field) {
    const {value, errorState} = useDefineCustomProperties((base, define) => {
        const flag: boolean = define({type: 'boolean', key: 'a', label: 'A', defaultValue: true});
        const title: string = define({type: 'string', key: 'b', label: 'B', defaultValue: 'x'});
        const maybeTitle: string | null = define({type: 'string', key: 'c', label: 'C'});
        const color: string = define({
            type: 'enum',
            key: 'd',
            label: 'D',
            possibleValues: [],
            defaultValue: 'red',
        });
        const maybeColor: string | null = define({
            type: 'enum',
            key: 'e',
            label: 'E',
            possibleValues: [],
        });
        const selectedTable: Table = define({
            type: 'table',
            key: 'f',
            label: 'F',
            defaultValue: table,
        });
        const maybeTable: Table | null = define({type: 'table', key: 'g', label: 'G'});
        const maybeField: Field | null = define({
            type: 'field',
            key: 'h',
            label: 'H',
            table: maybeTable,
            shouldFieldBeAllowed: ({config}) => config.type === FieldType.DATE,
        });

        const notNullTable: Table = define({type: 'table', key: 'i', label: 'I'});
        const notNullTitle: string = define({type: 'string', key: 'j', label: 'J'});
        const notNullField: Field = define({
            type: 'field',
            key: 'k',
            label: 'K',
            table,
            defaultValue: field,
        });
        define({type: 'strng', key: 'l', label: 'L'});
        define({type: 'string', key: 'm', label: 'M', defualtValue: 'x'});
        define({type: 'boolean', key: 'n', label: 'N'});
        define({type: 'enum', key: 'o', label: 'O'});

        return {
            flag,
            title,
            maybeTitle,
            color,
            maybeColor,
            selectedTable,
            maybeTable,
            maybeField,
            notNullTable,
            notNullTitle,
            notNullField,
        };
    });
    const flag: boolean = value.flag;
    const title: number = value.title;
    const error: Error | undefined = errorState?.error;
    return {flag, title, error};
}
