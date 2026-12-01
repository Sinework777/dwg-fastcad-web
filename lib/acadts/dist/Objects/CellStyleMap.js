import { NonGraphicalObject } from './NonGraphicalObject.js';
import { CellStyle } from '../Entities/TableEntity.js';
import { DxfFileToken } from '../DxfFileToken.js';
import { DxfSubclassMarker } from '../DxfSubclassMarker.js';
/** Named table-cell styles stored in the table style's extension dictionary. */
export class CellStyleMap extends NonGraphicalObject {
    cellStyles = [];
    get objectName() { return DxfFileToken.objectCellStyleMap; }
    get subclassMarker() { return DxfSubclassMarker.cellStyleMap; }
    clone() {
        const clone = super.clone();
        clone.cellStyles = this.cellStyles.map(style => Object.assign(new CellStyle(), style));
        return clone;
    }
}
