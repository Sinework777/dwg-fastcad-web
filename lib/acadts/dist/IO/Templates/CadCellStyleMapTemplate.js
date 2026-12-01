import { CellStyleMap } from '../../Objects/CellStyleMap.js';
import { CellStyle } from '../../Entities/TableEntity.js';
import { CadTemplate } from './CadTemplate.js';
import { CadCellStyleTemplate } from './CadTableEntityTemplate.js';
export class CadCellStyleMapTemplate extends CadTemplate {
    styles = [];
    currentEntry;
    constructor() { super(new CellStyleMap()); }
    addEntry() {
        this.currentEntry = new CellStyle();
        this.cadObject.cellStyles.push(this.currentEntry);
        this.styles.push(new CadCellStyleTemplate(this.currentEntry));
    }
    _build(builder) {
        super._build(builder);
        for (const style of this.styles)
            style.build(builder);
    }
}
