import { CadWriterBase } from '../CadWriterBase.js';
import { DxfWriterConfiguration } from './DxfWriterConfiguration.js';
import { DxfAsciiWriter } from './DxfStreamWriter/DxfAsciiWriter.js';
import { DxfBinaryWriter } from './DxfStreamWriter/DxfBinaryWriter.js';
import { DxfHeaderSectionWriter } from './DxfStreamWriter/DxfHeaderSectionWriter.js';
import { DxfClassesSectionWriter } from './DxfStreamWriter/DxfClassesSectionWriter.js';
import { DxfTablesSectionWriter } from './DxfStreamWriter/DxfTablesSectionWriter.js';
import { DxfBlocksSectionWriter } from './DxfStreamWriter/DxfBlocksSectionWriter.js';
import { DxfEntitiesSectionWriter } from './DxfStreamWriter/DxfEntitiesSectionWriter.js';
import { DxfObjectsSectionWriter } from './DxfStreamWriter/DxfObjectsSectionWriter.js';
import { DxfAcdsDataSectionWriter } from './DxfStreamWriter/DxfAcdsDataSectionWriter.js';
import { CadObjectHolder } from './CadObjectHolder.js';
import { DxfCode } from '../../DxfCode.js';
import { DxfFileToken } from '../../DxfFileToken.js';
import { encodeCadString } from '../TextEncoding.js';
import { ACadVersion } from '../../ACadVersion.js';
import { Insert } from '../../Entities/Insert.js';
import { Polyline } from '../../Entities/Polyline.js';
import { PolyfaceMesh } from '../../Entities/PolyfaceMesh.js';
import { Seqend } from '../../Entities/Seqend.js';
import { CadDictionary } from '../../Objects/CadDictionary.js';
import { Field } from '../../Objects/Field.js';
import { FieldList } from '../../Objects/FieldList.js';
class Uint8ArrayTextOutput {
    _stream;
    _encoding;
    _position = 0;
    constructor(stream, encoding) {
        this._stream = stream;
        this._encoding = encoding;
    }
    write(value) {
        const bytes = encodeCadString(value, this._encoding);
        this._ensureCapacity(bytes.length);
        this._stream.set(bytes, this._position);
        this._position += bytes.length;
    }
    flush() { }
    close() { }
    _ensureCapacity(length) {
        if (this._position + length > this._stream.length) {
            throw new Error('DXF output buffer is too small.');
        }
    }
}
class Uint8ArrayBinaryOutput {
    _stream;
    _position = 0;
    constructor(stream) {
        this._stream = stream;
    }
    write(value) {
        this._ensureCapacity(value.length);
        this._stream.set(value, this._position);
        this._position += value.length;
    }
    flush() { }
    close() { }
    _ensureCapacity(length) {
        if (this._position + length > this._stream.length) {
            throw new Error('DXF output buffer is too small.');
        }
    }
}
export class DxfWriter extends CadWriterBase {
    isBinary;
    _writer;
    _objectHolder = new CadObjectHolder();
    constructor(stream, document, binary = false) {
        super(stream, document);
        this.isBinary = binary;
        this.configuration = new DxfWriterConfiguration();
    }
    write() {
        super.write();
        // Array-based child collections do not register newly constructed children
        // automatically. Set owners and allocate handles before writing HANDSEED.
        for (const block of this._document.blockRecords) {
            for (const entity of block.entities) {
                const children = entity instanceof Insert && entity.hasAttributes ? entity.attributes
                    : entity instanceof Polyline ? entity.vertices : null;
                if (!children)
                    continue;
                for (const child of children)
                    child.owner = entity;
                this._document.registerCollection(children);
                children.seqend ??= new Seqend();
                children.seqend.owner = entity;
                this._document.registerCollection(children.seqend);
                if (entity instanceof PolyfaceMesh) {
                    for (const face of entity.faces)
                        face.owner = entity;
                    this._document.registerCollection(entity.faces);
                }
            }
        }
        this._prepareFields();
        this._createStreamWriter();
        this._objectHolder.objects.push(this._document.rootDictionary);
        this._writeHeader();
        if (this._document.header.version > ACadVersion.AC1009)
            this._writeDxfClasses();
        this._writeTables();
        this._writeBlocks();
        this._writeEntities();
        if (this._document.header.version > ACadVersion.AC1009)
            this._writeObjects();
        this._writeACDSData();
        this._writer.write(DxfCode.Start, DxfFileToken.endOfFile);
        this._writer.flush();
        if (this.configuration.closeStream) {
            this._writer.close();
        }
    }
    dispose() {
        this._writer.dispose();
    }
    static writeToStream(stream, document, binary = false, configuration, notification) {
        const writer = new DxfWriter(stream, document, binary);
        if (configuration) {
            writer.configuration = configuration;
        }
        writer.onNotification = notification ?? null;
        writer.write();
        writer.dispose();
    }
    _prepareFields() {
        const objects = [...this._document.getCadObjects()];
        const visited = new Set();
        const fields = [];
        const lists = [];
        for (let index = 0; index < objects.length; index++) {
            const item = objects[index];
            if (visited.has(item))
                continue;
            visited.add(item);
            if (item.xDictionary)
                objects.push(item.xDictionary);
            if (item instanceof CadDictionary) {
                for (const entry of item)
                    objects.push(entry);
            }
            if (item instanceof FieldList) {
                lists.push(item);
                for (const field of item.fields)
                    objects.push(field);
            }
            else if (item instanceof Field) {
                fields.push(item);
                for (const child of item.children) {
                    child.owner ??= item;
                    objects.push(child);
                }
            }
        }
        // Hard child links take precedence over the FIELDLIST's soft references.
        // Delay fallback owners until every parent has been visited.
        for (const list of lists) {
            for (const field of list.fields)
                field.owner ??= list;
        }
        let registeredFields = false;
        for (const field of fields) {
            if (field.document == null)
                registeredFields = true;
            this._document.registerCollection(field);
        }
        if (registeredFields)
            this._document.updateDxfClasses(this.configuration.resetDxfClasses);
    }
    _createStreamWriter() {
        if (this.isBinary) {
            this._writer = new DxfBinaryWriter(this._createBinaryTarget(), this._encoding);
        }
        else {
            const writer = new DxfAsciiWriter(this._createTextTarget());
            writer.decimalPrecision = this.configuration.decimalPrecision;
            this._writer = writer;
        }
        this._writer.writeOptional = this.configuration.writeOptionalValues;
        this._writer.legacyR12 = this._document.header.version <= ACadVersion.AC1009;
    }
    _createTextTarget() {
        if (this._stream instanceof Uint8Array) {
            return new Uint8ArrayTextOutput(this._stream, this._encoding);
        }
        return this._stream;
    }
    _createBinaryTarget() {
        if (this._stream instanceof Uint8Array) {
            return new Uint8ArrayBinaryOutput(this._stream);
        }
        return this._stream;
    }
    _writeHeader() {
        const writer = new DxfHeaderSectionWriter(this._writer, this._document, this._objectHolder, this.configuration);
        writer.onNotification = this.triggerNotification.bind(this);
        writer.write();
    }
    _writeDxfClasses() {
        const writer = new DxfClassesSectionWriter(this._writer, this._document, this._objectHolder, this.configuration);
        writer.onNotification = this.triggerNotification.bind(this);
        writer.write();
    }
    _writeTables() {
        const writer = new DxfTablesSectionWriter(this._writer, this._document, this._objectHolder, this.configuration);
        writer.onNotification = this.triggerNotification.bind(this);
        writer.write();
    }
    _writeBlocks() {
        const writer = new DxfBlocksSectionWriter(this._writer, this._document, this._objectHolder, this.configuration);
        writer.onNotification = this.triggerNotification.bind(this);
        writer.write();
    }
    _writeEntities() {
        const writer = new DxfEntitiesSectionWriter(this._writer, this._document, this._objectHolder, this.configuration);
        writer.onNotification = this.triggerNotification.bind(this);
        writer.write();
    }
    _writeObjects() {
        const writer = new DxfObjectsSectionWriter(this._writer, this._document, this._objectHolder, this.configuration);
        writer.onNotification = this.triggerNotification.bind(this);
        writer.write();
    }
    _writeACDSData() {
        if (this._document.header.version < ACadVersion.AC1027 || !this.configuration.writeACISData) {
            return;
        }
        const storage = this._document.createDataStorage();
        if (!storage)
            return;
        new DxfAcdsDataSectionWriter(storage, this._writer, this._document, this._objectHolder, this.configuration).write();
    }
    createDefaultConfiguration() {
        return new DxfWriterConfiguration();
    }
}
