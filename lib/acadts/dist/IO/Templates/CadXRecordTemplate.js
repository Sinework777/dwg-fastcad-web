import { XRecord } from '../../Objects/XRecrod.js';
import { NotificationType } from '../NotificationEventHandler.js';
import { CadTemplate } from './CadTemplate.js';
export class CadXRecordTemplate extends CadTemplate {
    _entries = [];
    constructor(cadObject) {
        super(cadObject ?? new XRecord());
    }
    addHandleReference(code, handle) {
        this._entries.push(this.cadObject.createEntry(code, handle));
    }
    _build(builder) {
        super._build(builder);
        for (const entry of this._entries) {
            const obj = builder.tryGetCadObject(entry.value);
            if (obj) {
                entry.value = obj;
            }
            else {
                builder.notify(`XRecord reference not found ${entry.code}|${entry.value}`, NotificationType.Warning);
            }
        }
    }
}
