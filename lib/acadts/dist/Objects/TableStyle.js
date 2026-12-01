import { NonGraphicalObject } from './NonGraphicalObject.js';
import { DxfFileToken } from '../DxfFileToken.js';
import { DxfSubclassMarker } from '../DxfSubclassMarker.js';
import { ObjectType } from '../Types/ObjectType.js';
import { CellStyle } from '../Entities/TableEntity.js';
import { TableFlowDirectionType } from './TableFlowDirectionType.js';
export class TableStyle extends NonGraphicalObject {
    static get default_() { return new TableStyle(TableStyle.defaultName); }
    cellStyles = [];
    dataCellStyle = TableStyle.createDefaultCellStyle('_Data', 3);
    description = '';
    flags = 0;
    flowDirection = TableFlowDirectionType.Down;
    headerCellStyle = TableStyle.createDefaultCellStyle('_Header', 2);
    horizontalCellMargin = 0.06;
    get objectName() { return DxfFileToken.objectTableStyle; }
    get objectType() { return ObjectType.UNLISTED; }
    get subclassMarker() { return DxfSubclassMarker.tableStyle; }
    suppressHeaderRow = false;
    suppressTitle = false;
    tableCellStyle = TableStyle.createDefaultCellStyle('Table', 4);
    titleCellStyle = TableStyle.createDefaultCellStyle('_Title', 1);
    verticalCellMargin = 0.06;
    static defaultName = 'Standard';
    constructor(name = '') {
        super(name);
    }
    static createDefaultCellStyle(name, id) {
        const style = new CellStyle();
        style.name = name;
        style.id = id;
        style.hasData = true;
        return style;
    }
}
export { TableFlowDirectionType } from './TableFlowDirectionType.js';
