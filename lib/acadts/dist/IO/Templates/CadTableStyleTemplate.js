import { TableStyle } from '../../Objects/TableStyle.js';
import { CadTemplate } from './CadTemplate.js';
import { CadCellStyleTemplate } from './CadTableEntityTemplate.js';
export class CadTableStyleTemplate extends CadTemplate {
    cellStyleTemplates = [];
    currentCellStyleTemplate;
    tableCellStyleTemplate = null;
    constructor(tableStyle) {
        super(tableStyle ?? new TableStyle());
    }
    createCurrentCellStyleTemplate() {
        this.currentCellStyleTemplate = new CadCellStyleTemplate();
        this.cellStyleTemplates.push(this.currentCellStyleTemplate);
        return this.currentCellStyleTemplate;
    }
    _build(builder) {
        super._build(builder);
        const tableStyle = this.cadObject;
        this.tableCellStyleTemplate?.build(builder);
        for (const item of this.cellStyleTemplates) {
            item.build(builder);
            switch (item.cellStyle.id) {
                case 1:
                    tableStyle.titleCellStyle = item.cellStyle;
                    break;
                case 2:
                    tableStyle.headerCellStyle = item.cellStyle;
                    break;
                case 3:
                    tableStyle.dataCellStyle = item.cellStyle;
                    break;
            }
            if (!tableStyle.cellStyles.includes(item.cellStyle)) {
                tableStyle.cellStyles.push(item.cellStyle);
            }
        }
    }
}
