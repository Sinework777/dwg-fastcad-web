import { ObjectType } from '../Types/ObjectType.js';
import { TableEntry } from './TableEntry.js';
export class ViewportEntityHeader extends TableEntry {
    // Legacy VP_ENT_HDR records can be unnamed, unlike symbol table entries.
    get name() { return this._name; }
    set name(value) {
        if (value === '')
            this._name = value;
        else
            super.name = value;
    }
    blockRecord = null;
    get objectType() {
        return ObjectType.VP_ENT_HDR;
    }
}
