import EventEmitter from 'events';
import {
    type AppInterface,
    type FieldTypeConfig,
    type FieldTypeProviderCore,
    type GlobalConfigHelpers,
} from '../../shared/types/airtable_interface_core';
import {
    type AirtableInterface,
    type SdkInitData,
    type IdGenerator,
    type BlockInstallationPageElementCustomPropertyForAirtableInterface,
    type SubElementSelectionState,
    type UrlConstructor,
} from '../../interface/types/airtable_interface';
import {type FieldId, type RecordId} from '../../shared/types/hyper_ids';
import {type CollaboratorData} from '../../shared/types/collaborator';
import {cloneDeep, type ObjectMap} from '../../shared/private_utils';
import {spawnError} from '../../shared/error_utils';
import {type ModelChange} from '../../shared/types/base_core';
import {type FieldData} from '../../interface/types/field';
import {type PermissionCheckResult} from '../../shared/types/mutations_core';
import {type Mutation} from '../../interface/types/mutations';
import {type FileUploadFromBlock} from '../../shared/types/attachment';

/** @internal */
const fieldTypeProvider: FieldTypeProviderCore = {
    isComputed(fieldData: FieldData): boolean {
        return false;
    },
    getConfig: (
        appInterface: AppInterface,
        fieldData: FieldData,
        fieldNamesById: ObjectMap<FieldId, string>,
    ) => {
        return {
            type: fieldData.type,
            options: fieldData.typeOptions,
        } as FieldTypeConfig;
    },
    convertStringToCellValue(appInterface: AppInterface, string: string, fieldData: FieldData) {
        return '';
    },
    convertCellValueToString(appInterface: AppInterface, cellValue: unknown, fieldData: FieldData) {
        return '';
    },
    getCellRendererData(
        appInterface: AppInterface,
        cellValue: unknown,
        fieldData: FieldData,
        shouldWrap: boolean,
    ) {
        return {cellValueHtml: `<pre>${JSON.stringify(cellValue)}</pre>`, attributes: {}};
    },
    validateCellValueForUpdate(
        appInterface: AppInterface,
        newCellValue: unknown,
        currentCellValue: unknown,
        fieldData: FieldData,
    ) {
        return {isValid: true};
    },
};

/** @internal */
const urlConstructor: UrlConstructor = {
    getAttachmentClientUrl(appInterface, attachmentId, attachmentUrl) {
        return attachmentUrl;
    },
};

/** @internal */
const globalConfigHelpers: GlobalConfigHelpers = {
    validatePath(path, store) {
        return {isValid: true};
    },
    validateAndApplyUpdates(updates, store) {
        throw spawnError('validateAndApplyUpdates unimplemented');
    },
};

/** @internal */
const idGenerator: IdGenerator = {
    generateRecordId: () => 'recGeneratedMockId',
};

/**
 * An abstract base class with a common interface exposed to both Blocks SDK's
 * internal automated test suite and the blocks-testing public repo.
 *
 * @hidden
 */
export abstract class AbstractMockAirtableInterface
    extends EventEmitter
    implements AirtableInterface
{
    sdkInitData!: SdkInitData;

    private _initData: SdkInitData;

    constructor(initData: SdkInitData) {
        super();
        this._initData = cloneDeep(initData);
        this.reset();
    }

    /**
     * Revert the mock interface to its initial state. This includes:
     *
     * - removing all event listeners
     * - restoring the database schema
     */
    reset() {
        this.removeAllListeners();
        this.sdkInitData = cloneDeep(this._initData);
    }

    get fieldTypeProvider() {
        return fieldTypeProvider;
    }

    get urlConstructor() {
        return urlConstructor;
    }

    get globalConfigHelpers() {
        return globalConfigHelpers;
    }

    get idGenerator() {
        return idGenerator;
    }

    assertAllowedSdkPackageVersion() {}

    applyMutationAsync(mutation: Mutation, opts?: {holdForMs?: number}): Promise<void> {
        return Promise.resolve();
    }

    uploadAttachmentFileToRecordAsync(params: {
        tableId: string;
        recordId: string;
        fieldId: string;
        fileUploadFromBlock: FileUploadFromBlock;
    }): Promise<boolean> {
        return Promise.resolve(true);
    }

    checkPermissionsForMutation(mutation: Mutation): PermissionCheckResult {
        return {
            hasPermission: true,
        };
    }

    fetchForeignRecordsAsync(
        tableId: string,
        recordId: string,
        fieldId: string,
        filterString: string,
    ): Promise<{records: ReadonlyArray<{id: RecordId; name: string}>}> {
        return Promise.resolve({records: []});
    }

    fetchEnterpriseUsersAsync(
        filterString: string,
        limit?: number,
    ): Promise<{users: ReadonlyArray<CollaboratorData>}> {
        return Promise.resolve({users: []});
    }

    setCustomPropertiesAsync(
        properties: Array<BlockInstallationPageElementCustomPropertyForAirtableInterface>,
    ): Promise<boolean> {
        return Promise.resolve(true);
    }

    setSelectedSubElementAsync(
        selectedSubElement: SubElementSelectionState | null,
    ): Promise<boolean> {
        return Promise.resolve(true);
    }

    fetchAndSubscribeToSelectionDataAsync(
        callback: (data: {selectedSubElementId: string | null}) => void,
    ): Promise<{
        selectedSubElementId: string | null;
    }> {
        this.on('selectedSubElementIdUpdates', callback);
        return Promise.resolve({selectedSubElementId: null});
    }

    unsubscribeFromSelectionData(): void {}

    setSearchParamsAsync(searchParams: Record<string, string>): Promise<boolean> {
        return Promise.resolve(true);
    }

    subscribeToSearchParamsUpdates(
        callback: (data: {searchParams: Record<string, string>}) => void,
    ): void {
        this.on('searchParamsUpdates', callback);
    }

    subscribeToModelUpdates(fn: (...args: any[]) => void) {
        this.on('modelupdates', fn);
    }

    subscribeToGlobalConfigUpdates() {}

    triggerModelUpdates(changes: ReadonlyArray<ModelChange>) {
        this.emit('modelupdates', {changes});
    }

    triggerGlobalConfigUpdates() {}

    async loadDynamicQueryAsync(_args: {
        key: string;
        tableId: string;
        fieldIds: ReadonlyArray<string>;
        recordIds: ReadonlyArray<string> | null;
    }): Promise<void> {}
    unloadDynamicQuery(_args: {key: string}): void {}

    abstract expandRecord(tableId: string, recordId: string): void;
    abstract openCommentsPanel(tableId: string, recordId: string): void;
    abstract openRevisionHistory(tableId: string, recordId: string): void;
    abstract reloadFrame(): void;
    abstract trackEvent(): void;
    abstract trackExposure(): void;
    abstract sendStat(): void;
}
