import { DxfSectionWriterBase } from './DxfSectionWriterBase.js';
import { DxfFileToken } from '../../../DxfFileToken.js';
export class DxfEntitiesSectionWriter extends DxfSectionWriterBase {
    get sectionName() {
        return DxfFileToken.entitiesSection;
    }
    constructor(writer, document, objectHolder, configuration) {
        super(writer, document, objectHolder, configuration);
    }
    writeSection() {
        for (let index = 0; index < this.holder.entities.length; index++) {
            const item = this.holder.entities[index];
            this.writeEntity(item);
        }
        this.holder.entities.length = 0;
    }
}
