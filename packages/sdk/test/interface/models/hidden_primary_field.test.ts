import {MockAirtableInterface} from '../airtable_interface_mocks/mock_airtable_interface';
import {InterfaceBlockSdk} from '../../../src/interface/sdk';
import {type Record} from '../../../src/interface/models/record';
import {type Table} from '../../../src/interface/models/table';
import {type FieldId, type RecordId, type TableId} from '../../../src/shared/types/hyper_ids';
import {type ObjectMap} from '../../../src/shared/private_utils';

const mockAirtableInterface = MockAirtableInterface.linkedRecordsExample();
jest.mock('../../../src/injected/airtable_interface', () => ({
    __esModule: true,
    default: () => mockAirtableInterface,
}));

const createdTime = '2020-01-01T00:00:00.000Z';

/**
 * The host builds `fieldsById` from the page element's `visibleColumnIds` but reports
 * `primaryFieldId` unconditionally, so hiding the primary column leaves the ID pointing at a
 * field the extension never receives.
 */
const hidePrimaryField = (tableId: TableId) => {
    const tableData = mockAirtableInterface.sdkInitData.baseData.tablesById[tableId];
    delete tableData.fieldsById[tableData.primaryFieldId];
};

const makeRecord = (
    tableId: TableId,
    id: RecordId,
    cellValuesByFieldId: ObjectMap<FieldId, unknown>,
) => {
    const tableData = mockAirtableInterface.sdkInitData.baseData.tablesById[tableId];
    tableData.recordsById[id] = {id, cellValuesByFieldId, createdTime};
    tableData.recordOrder.push(id);
};

const triggerCellValueUpdate = (fieldId: FieldId, value: unknown) => {
    mockAirtableInterface.triggerModelUpdates([
        {
            path: ['tablesById', 'tblFirst', 'recordsById', 'recA', 'cellValuesByFieldId', fieldId],
            value,
        },
    ]);
};

describe('when the primary field is hidden from the extension', () => {
    let table: Table;
    let record: Record;

    beforeEach(() => {
        hidePrimaryField('tblFirst');
        hidePrimaryField('tblSecond');
        makeRecord('tblFirst', 'recA', {fld1stLinked: [{id: 'rec2ndA'}]});
        makeRecord('tblSecond', 'rec2ndA', {fld2ndSecondary: 'Anna'});

        const sdk = new InterfaceBlockSdk(mockAirtableInterface);
        table = sdk.base.getTableByName('First Table');
        record = sdk.base.__getRecordStore('tblFirst').getRecordByIdIfExists('recA') as Record;
    });

    afterEach(() => {
        mockAirtableInterface.reset();
    });

    it('getPrimaryFieldIfExists returns null while primaryField still throws', () => {
        expect(table.getPrimaryFieldIfExists()).toBeNull();
        expect(() => table.primaryField).toThrow(
            "No field with ID fld1stPrimary in table 'First Table'",
        );
    });

    it('a cell value sync tick does not throw', () => {
        const onChange = jest.fn();
        record.watch('cellValues', onChange);

        triggerCellValueUpdate('fld1stLinked', [{id: 'rec2ndA'}, {id: 'rec2ndB'}]);

        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('record.name is empty without reading a cell', () => {
        expect(record.name).toBe('');
        expect(
            mockAirtableInterface.fieldTypeProvider.convertCellValueToString,
        ).not.toHaveBeenCalled();
    });

    it('field.isPrimaryField is false for the fields the extension did receive', () => {
        expect(table.getFieldById('fld1stLinked').isPrimaryField).toBe(false);
    });

    it('selectRecords does not ask the host for the primary field', () => {
        const queryResult = table.selectRecords({fields: ['fld1stLinked']});

        expect(queryResult.__poolKey).toBe(
            JSON.stringify(['table', 'tblFirst', ['fld1stLinked'], null]),
        );
    });

    it('selectLinkedRecordsFromCell does not ask the host for the linked primary field', () => {
        const queryResult = record.selectLinkedRecordsFromCell(table.getFieldById('fld1stLinked'), {
            fields: ['fld2ndSecondary'],
        });

        expect(queryResult.__poolKey).toBe(
            JSON.stringify(['linked', 'recA', 'fld1stLinked', ['fld2ndSecondary']]),
        );
    });
});

describe('when the primary field is visible to the extension', () => {
    let table: Table;
    let record: Record;

    beforeEach(() => {
        makeRecord('tblFirst', 'recA', {fld1stPrimary: 'Alice', fld1stLinked: []});

        const sdk = new InterfaceBlockSdk(mockAirtableInterface);
        table = sdk.base.getTableByName('First Table');
        record = sdk.base.__getRecordStore('tblFirst').getRecordByIdIfExists('recA') as Record;
    });

    afterEach(() => {
        mockAirtableInterface.reset();
    });

    it('getPrimaryFieldIfExists resolves the primary field', () => {
        expect(table.getPrimaryFieldIfExists()).toBe(table.primaryField);
    });

    it('still notifies name watchers when the primary cell changes', () => {
        const onChange = jest.fn();
        record.watch('name', onChange);

        triggerCellValueUpdate('fld1stPrimary', 'Bob');

        expect(onChange).toHaveBeenCalledTimes(1);
    });
});
