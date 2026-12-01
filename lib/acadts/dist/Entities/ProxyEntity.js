import { Entity } from './Entity.js';
import { DxfFileToken } from '../DxfFileToken.js';
import { DxfSubclassMarker } from '../DxfSubclassMarker.js';
import { ObjectType } from '../Types/ObjectType.js';
import { ACadVersion } from '../ACadVersion.js';
import { DwgStreamReaderBase } from '../IO/DWG/DwgStreamReaders/DwgStreamReaderBase.js';
import '../IO/DWG/DwgStreamReaders/DwgStreamReaderFactory.js';
import { DwgStreamWriterBase } from '../IO/DWG/DwgStreamWriters/DwgStreamWriterBase.js';
import '../IO/DWG/DwgStreamWriters/DwgStreamWriterFactory.js';
export class ProxyEntity extends Entity {
    get classId() {
        return this.dxfClass?.classNumber ?? 0;
    }
    get drawingFormat() {
        return this.version | (this.maintenanceVersion << 16);
    }
    dxfClass = null;
    maintenanceVersion = 0;
    data = null;
    binaryData = null;
    stringData = null;
    referencedObjectHandles = [];
    get objectName() {
        return DxfFileToken.entityProxyEntity;
    }
    get objectType() {
        return ObjectType.ACAD_PROXY_ENTITY;
    }
    originalDataFormatDxf = false;
    proxyClassId = 498;
    get subclassMarker() {
        return DxfSubclassMarker.proxyEntity;
    }
    version = ACadVersion.Unknown;
    getStringDataText() {
        if (this.stringData === null)
            return '';
        return DwgStreamReaderBase.getStreamHandler(this.version, this.stringData).readVariableText();
    }
    addStringDataText(text, encoding = 'utf-8') {
        const buffer = new Uint8Array(text.length * 4 + 16);
        const writer = DwgStreamWriterBase.getStreamWriter(this.version, buffer, encoding);
        writer.writeVariableText(text);
        const bytes = buffer.slice(0, Math.ceil(writer.positionInBits / 8));
        const combined = new Uint8Array((this.stringData?.length ?? 0) + bytes.length);
        if (this.stringData)
            combined.set(this.stringData);
        combined.set(bytes, this.stringData?.length ?? 0);
        this.stringData = combined;
    }
    applyTransform(transform) {
        // No-op
    }
    getBoundingBox() {
        return null;
    }
}
