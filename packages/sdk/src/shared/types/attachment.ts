import {type AttachmentId} from './hyper_ids';

/** @hidden */
export interface AttachmentData {
    id: AttachmentId;
    url: string;
    filename: string;
    size?: number;
    type?: string;
    thumbnails?: {
        small?: {
            url: string;
            width: number;
            height: number;
        };
        large?: {
            url: string;
            width: number;
            height: number;
        };
        full?: {
            url: string;
            width: number;
            height: number;
        };
    };
}

/** @hidden */
export interface FileUploadFromBlock {
    blob: Blob;
    filename: string;
    /** The blob's own type. Empty when the blob has none; the host then infers it from the filename. */
    contentType: string;
}
