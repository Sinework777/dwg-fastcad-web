import { ExtendedDataDictionary } from './XData/ExtendedDataDictionary.js';
import { isOrientable } from './IOrientable.js';
import { createDxfClassDefinition } from './Classes/DxfClassDefinitionRegistry.js';
export class CadObject {
    document = null;
    get extendedData() {
        return this._extendedData ??= new ExtendedDataDictionary(this);
    }
    set extendedData(value) { this._extendedData = value; }
    handle = 0;
    get hasDynamicSubclass() { return false; }
    get objectName() { return ""; }
    owner = null;
    get reactors() {
        return this._reactors ??= [];
    }
    get xDictionary() { return this._xdictionary; }
    set xDictionary(value) {
        if (value == null)
            return;
        this._xdictionary = value;
        this._xdictionary.owner = this;
        if (this.document != null) {
            this.document.registerCollection(this._xdictionary);
        }
    }
    _extendedData = null;
    _reactors = null;
    _xdictionary = null;
    constructor() { }
    addReactor(reactor) {
        (this._reactors ??= []).push(reactor);
    }
    cleanReactors() {
        if (!this._reactors)
            return;
        const reactors = [...this._reactors];
        for (const reactor of reactors) {
            if (reactor.document !== this.document) {
                const idx = this._reactors.indexOf(reactor);
                if (idx >= 0)
                    this._reactors.splice(idx, 1);
            }
        }
    }
    clone() {
        // Shallow-copy the object graph, then reset document-owned state below.
        const clone = Object.create(Object.getPrototypeOf(this));
        Object.assign(clone, this);
        clone.handle = 0;
        clone.document = null;
        clone.owner = null;
        clone._reactors = null;
        clone._extendedData = null;
        clone.xDictionary = this._xdictionary?.clone() ?? null;
        return clone;
    }
    createExtendedDictionary() {
        if (this._xdictionary == null) {
            const { CadDictionary: CadDictionaryImpl } = require('./Objects/CadDictionary');
            this.xDictionary = new CadDictionaryImpl();
        }
        return this._xdictionary;
    }
    removeReactor(reactor) {
        if (!this._reactors)
            return false;
        const idx = this._reactors.indexOf(reactor);
        if (idx >= 0) {
            this._reactors.splice(idx, 1);
            return true;
        }
        return false;
    }
    getDxfClass() {
        return createDxfClassDefinition(this.objectName);
    }
    isValid(format, version) {
        return this.validate(format, version).length === 0;
    }
    validate(_format, _version) {
        const errors = [];
        if (isOrientable(this) && this.normal.getLength() <= Number.EPSILON) {
            errors.push('normal vector cannot be zero.');
        }
        return errors;
    }
    toString() {
        return `${this.objectName}:${this.handle}`;
    }
    /** @internal */
    assignDocument(doc) {
        this.document = doc;
        if (this.xDictionary != null) {
            doc.registerCollection(this.xDictionary);
        }
        if (this._extendedData && this._extendedData.size > 0) {
            const entries = [...this.extendedData.entries()];
            this.extendedData.clear();
            for (const [key, value] of entries) {
                this.extendedData.add(key, value);
            }
        }
    }
    /** @internal */
    unassignDocument() {
        if (this.xDictionary != null) {
            this.document?.unregisterCollection(this.xDictionary);
        }
        this.handle = 0;
        this.document = null;
        if (this._extendedData && this._extendedData.size > 0) {
            const entries = [...this.extendedData.entries()];
            this.extendedData.clear();
            for (const [key, value] of entries) {
                this.extendedData.add(key, value);
            }
        }
        if (this._reactors)
            this._reactors.length = 0;
    }
    static updateCollection(entry, table) {
        if (table == null || entry == null)
            return entry;
        return table.tryAdd(entry);
    }
    static updateCollectionStatic(entry, table) {
        return CadObject.updateCollection(entry, table);
    }
    updateCollection(entry, table) {
        return CadObject.updateCollection(entry, table);
    }
    updateTableEntry(entry, assignValue, table) {
        if (table == null || entry == null)
            return entry;
        return table.updateReference(this, entry, assignValue);
    }
    updateCollectionEntry(entry, assignValue, collection) {
        if (collection == null || entry == null)
            return entry;
        return collection.updateReference(this, entry, assignValue);
    }
}
