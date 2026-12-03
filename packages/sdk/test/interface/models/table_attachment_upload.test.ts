import {MockAirtableInterface} from '../airtable_interface_mocks/mock_airtable_interface';
import {type Base} from '../../../src/interface/models/base';
import {type Table} from '../../../src/interface/models/table';
import {FieldType} from '../../../src/shared/types/field_core';
import {InterfaceBlockSdk} from '../../../src/interface/sdk';

const mockAirtableInterface = MockAirtableInterface.projectTrackerExample();
jest.mock('../../../src/injected/airtable_interface', () => ({
    __esModule: true,
    default: () => mockAirtableInterface,
}));

describe('Table attachment upload (interface SDK)', () => {
    let sdk: InterfaceBlockSdk;
    let base: Base;

    const makeTable = (): Table => {
        mockAirtableInterface.triggerModelUpdates([
            {
                path: ['tablesById', 'tblTest'],
                value: {
                    id: 'tblTest',
                    name: 'Test table',
                    primaryFieldId: 'fldText',
                    fieldsById: {
                        fldAttach: {
                            id: 'fldAttach',
                            name: 'Attachments',
                            type: FieldType.MULTIPLE_ATTACHMENTS,
                            typeOptions: null,
                            description: null,
                            lock: null,
                            isSynced: false,
                            isEditable: true,
                        },
                        fldText: {
                            id: 'fldText',
                            name: 'Name',
                            type: FieldType.SINGLE_LINE_TEXT,
                            typeOptions: null,
                            description: null,
                            lock: null,
                            isSynced: false,
                            isEditable: true,
                        },
                    },
                    recordsById: {},
                    recordOrder: [],
                    isRecordExpansionEnabled: true,
                    canCreateRecordsInline: true,
                    canEditRecordsInline: true,
                    canDestroyRecordsInline: true,
                    lock: null,
                    externalSyncById: null,
                    description: null,
                },
            },
        ]);
        mockAirtableInterface.triggerModelUpdates([
            {
                path: ['tableOrder'],
                value: ['tblTest', ...mockAirtableInterface.sdkInitData.baseData.tableOrder],
            },
        ]);
        return base.getTableById('tblTest');
    };

    beforeEach(() => {
        sdk = new InterfaceBlockSdk(mockAirtableInterface);
        base = sdk.base;
    });

    afterEach(() => {
        mockAirtableInterface.reset();
    });

    describe('uploadAttachmentBlobsToRecordAsync', () => {
        it('calls uploadAttachmentFileToRecordAsync with correct args for a single File', async () => {
            const table = makeTable();
            const file = new File(['hello'], 'hello.txt', {type: 'text/plain'});

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob: file}]);

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledTimes(
                1,
            );
            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledWith({
                tableId: 'tblTest',
                recordId: 'recTest',
                fieldId: 'fldAttach',
                fileUploadFromBlock: expect.objectContaining({
                    blob: file,
                    filename: 'hello.txt',
                    contentType: 'text/plain',
                }),
            });
        });

        it('calls uploadAttachmentFileToRecordAsync once per file', async () => {
            const table = makeTable();

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [
                {blob: new Blob(['a'], {type: 'text/plain'})},
                {blob: new Blob(['b'], {type: 'text/plain'})},
            ]);

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledTimes(
                2,
            );
        });

        it('uses the explicit filename when provided', async () => {
            const table = makeTable();
            const blob = new Blob(['data'], {type: 'image/png'});

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [
                {blob, filename: 'explicit.png'},
            ]);

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledWith(
                expect.objectContaining({
                    fileUploadFromBlock: expect.objectContaining({filename: 'explicit.png'}),
                }),
            );
        });

        it('falls back to File.name when no explicit filename is given', async () => {
            const table = makeTable();
            const file = new File(['data'], 'from-file.jpg', {type: 'image/jpeg'});

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob: file}]);

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledWith(
                expect.objectContaining({
                    fileUploadFromBlock: expect.objectContaining({filename: 'from-file.jpg'}),
                }),
            );
        });

        it('falls back to "attachment" for a plain Blob with no name', async () => {
            const table = makeTable();
            const blob = new Blob(['data'], {type: 'image/png'});

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob}]);

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledWith(
                expect.objectContaining({
                    fileUploadFromBlock: expect.objectContaining({filename: 'attachment'}),
                }),
            );
        });

        it('sends an empty contentType when blob.type is empty', async () => {
            const table = makeTable();
            const blob = new Blob(['data']);

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob}]);

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledWith(
                expect.objectContaining({
                    fileUploadFromBlock: expect.objectContaining({
                        contentType: '',
                    }),
                }),
            );
        });

        it('throws when the field is not an attachment field', async () => {
            const table = makeTable();
            const blob = new Blob(['data'], {type: 'text/plain'});

            await expect(
                table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldText', [{blob}]),
            ).rejects.toThrow('is not an attachment field');

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).not.toHaveBeenCalled();
        });

        it('throws when an attachment upload fails', async () => {
            const table = makeTable();
            const blob = new Blob(['data'], {type: 'text/plain'});
            mockAirtableInterface.uploadAttachmentFileToRecordAsync.mockImplementation(async () => {
                return false;
            });

            await expect(
                table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob}]),
            ).rejects.toThrow(/Attachment upload failed/);
        });

        it('ignores an empty explicit filename and uses the File name', async () => {
            const table = makeTable();
            const file = new File(['data'], 'from-file.jpg', {type: 'image/jpeg'});

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [
                {blob: file, filename: ''},
            ]);

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledWith(
                expect.objectContaining({
                    fileUploadFromBlock: expect.objectContaining({filename: 'from-file.jpg'}),
                }),
            );
        });

        it('falls back to "attachment" when the File name is empty', async () => {
            const table = makeTable();
            const file = new File(['data'], '', {type: 'text/plain'});

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob: file}]);

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledWith(
                expect.objectContaining({
                    fileUploadFromBlock: expect.objectContaining({filename: 'attachment'}),
                }),
            );
        });

        it('throws without uploading anything when a later entry has no Blob', async () => {
            const table = makeTable();
            const file = new File(['data'], 'a.txt', {type: 'text/plain'});

            await expect(
                table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [
                    {blob: file},
                    file as any,
                ]),
            ).rejects.toThrow('Cannot upload attachments: files[1].blob must be a Blob or File');

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).not.toHaveBeenCalled();
        });

        it('throws when a filename is not a string', async () => {
            const table = makeTable();
            const blob = new Blob(['data'], {type: 'text/plain'});

            await expect(
                table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [
                    {blob, filename: 123 as any},
                ]),
            ).rejects.toThrow('Cannot upload attachments: files[0].filename must be a string');

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).not.toHaveBeenCalled();
        });

        it('throws when files is not an array', async () => {
            const table = makeTable();
            const blob = new Blob(['data'], {type: 'text/plain'});

            await expect(
                table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', {blob} as any),
            ).rejects.toThrow('Cannot upload attachments: files must be an array');

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).not.toHaveBeenCalled();
        });

        it('includes the host error message when the host rejects', async () => {
            const table = makeTable();
            const blob = new Blob(['data'], {type: 'text/plain'});
            mockAirtableInterface.uploadAttachmentFileToRecordAsync.mockRejectedValue(
                new Error('File is too large'),
            );

            await expect(
                table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob}]),
            ).rejects.toThrow("Attachment upload failed for file 'attachment': File is too large");
        });

        it('says which file failed and stops uploading the rest', async () => {
            const table = makeTable();
            mockAirtableInterface.uploadAttachmentFileToRecordAsync
                .mockResolvedValueOnce(true)
                .mockResolvedValueOnce(false);

            await expect(
                table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [
                    {blob: new File(['a'], 'a.txt')},
                    {blob: new File(['b'], 'b.txt')},
                    {blob: new File(['c'], 'c.txt')},
                ]),
            ).rejects.toThrow(
                "Attachment upload failed for file 'b.txt' (file 2 of 3; 1 earlier file(s) were added to the record and the rest were not uploaded)",
            );

            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).toHaveBeenCalledTimes(
                2,
            );
        });

        it('throws with the permission reason when the user cannot upload to the field', async () => {
            const table = makeTable();
            const blob = new Blob(['data'], {type: 'text/plain'});
            mockAirtableInterface.checkPermissionsForMutation.mockReturnValue({
                hasPermission: false,
                reasonDisplayString: 'Read only',
            });

            await expect(
                table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob}]),
            ).rejects.toThrow('Cannot upload attachments: Read only');

            const mutation = (mockAirtableInterface.checkPermissionsForMutation as jest.Mock).mock
                .calls[0][0];
            expect(mutation).toEqual(
                expect.objectContaining({
                    tableId: 'tblTest',
                    records: [{id: 'recTest', cellValuesByFieldId: {fldAttach: undefined}}],
                }),
            );
            expect(mockAirtableInterface.uploadAttachmentFileToRecordAsync).not.toHaveBeenCalled();
        });

        it('passes the blob to the host as-is', async () => {
            const table = makeTable();
            const blob = new Blob(['hello world'], {type: 'text/plain'});

            await table.uploadAttachmentBlobsToRecordAsync('recTest', 'fldAttach', [{blob}]);

            const call = (mockAirtableInterface.uploadAttachmentFileToRecordAsync as jest.Mock).mock
                .calls[0][0];
            expect(call.fileUploadFromBlock.blob).toBe(blob);
        });
    });

    describe('checkPermissionsForUploadAttachmentBlobs', () => {
        it('returns hasPermission: true when mutation is permitted', () => {
            const table = makeTable();
            mockAirtableInterface.checkPermissionsForMutation.mockReturnValue({
                hasPermission: true,
            });
            expect(table.checkPermissionsForUploadAttachmentBlobs('recTest', 'fldAttach')).toEqual({
                hasPermission: true,
            });
        });

        it('returns hasPermission: false with reason when denied', () => {
            const table = makeTable();
            mockAirtableInterface.checkPermissionsForMutation.mockReturnValue({
                hasPermission: false,
                reasonDisplayString: 'Read only',
            });
            expect(table.checkPermissionsForUploadAttachmentBlobs('recTest', 'fldAttach')).toEqual({
                hasPermission: false,
                reasonDisplayString: 'Read only',
            });
        });

        it('returns hasPermission: false when the field is not an attachment field', () => {
            const table = makeTable();
            mockAirtableInterface.checkPermissionsForMutation.mockReturnValue({
                hasPermission: true,
            });
            expect(table.checkPermissionsForUploadAttachmentBlobs('recTest', 'fldText')).toEqual({
                hasPermission: false,
                reasonDisplayString:
                    "Field 'Name' in table 'Test table' is not an attachment field",
            });
            expect(mockAirtableInterface.checkPermissionsForMutation).not.toHaveBeenCalled();
        });

        it('can be called with no args', () => {
            const table = makeTable();
            expect(() => table.checkPermissionsForUploadAttachmentBlobs()).not.toThrow();
        });
    });

    describe('hasPermissionToUploadAttachmentBlobs', () => {
        it('returns true when permitted', () => {
            const table = makeTable();
            mockAirtableInterface.checkPermissionsForMutation.mockReturnValue({
                hasPermission: true,
            });
            expect(table.hasPermissionToUploadAttachmentBlobs()).toBe(true);
        });

        it('returns false when denied', () => {
            const table = makeTable();
            mockAirtableInterface.checkPermissionsForMutation.mockReturnValue({
                hasPermission: false,
                reasonDisplayString: 'Read only',
            });
            expect(table.hasPermissionToUploadAttachmentBlobs()).toBe(false);
        });

        it('returns false when the field is not an attachment field', () => {
            const table = makeTable();
            mockAirtableInterface.checkPermissionsForMutation.mockReturnValue({
                hasPermission: true,
            });
            expect(table.hasPermissionToUploadAttachmentBlobs('recTest', 'fldText')).toBe(false);
        });
    });
});
