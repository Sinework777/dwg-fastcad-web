import { AcdsSchema } from './AcdsSchema.js';
import { AcdsRecord } from './AcdsRecord.js';
import { AcdsSchemaProperty } from './AcdsSchemaProperty.js';
import { AcdsRecordColumn } from './AcdsRecordColumn.js';
export class CadFileDataStorage {
    static acDb3DSolidAsmData = 'AcDb3DSolid_ASM_Data';
    static acDbDsId = 'AcDbDs::ID';
    static asmData = 'ASM_Data';
    static handleAttribute = 'AcDbDs::HandleAttribute';
    static handleAttributeSchemaName = 'AcDbDs::HandleAttributeSchema';
    static indexable = 'AcDs:Indexable';
    static indexedPropertySchemaName = 'AcDbDs::IndexedPropertySchema';
    static legacy = 'AcDbDs::Legacy';
    static legacySchemaName = 'AcDbDs::LegacySchema';
    static thumbnailData = 'Thumbnail_Data';
    static thumbnailSchema = 'AcDb_Thumbnail_Schema';
    static treatedAsObjectData = 'AcDbDs::TreatedAsObjectData';
    static treatedAsObjectDataSchemaName = 'AcDbDs::TreatedAsObjectDataSchema';
    /** Compatibility alias for earlier readers. */
    static id = CadFileDataStorage.acDbDsId;
    records = [];
    schemes = [];
    constructor(geometries) {
        if (!geometries)
            return;
        const names = CadFileDataStorage;
        this.addSchema(names.thumbnailSchema, [
            [names.acDbDsId, 10, 8], [names.thumbnailData, 15, 0], [names.treatedAsObjectData, 1, 1],
        ]);
        this.addSchema(names.treatedAsObjectDataSchemaName, [[names.treatedAsObjectData, 1, 0]]);
        this.addSchema(names.legacySchemaName, [[names.legacy, 1, 0]]);
        this.addSchema(names.indexedPropertySchemaName, [[names.indexable, 1, 0]]);
        this.addSchema(names.handleAttributeSchemaName, [[names.handleAttribute, 1, 0]]);
        this.addSchema(names.acDb3DSolidAsmData, [[names.acDbDsId, 10, 8], [names.asmData, 15, 0]]);
        for (const geometry of geometries) {
            const record = new AcdsRecord();
            // Use the schema actually built above, rather than upstream's provisional zero index.
            record.index = this.schemes[this.schemes.length - 1].index;
            record.columns.set(CadFileDataStorage.acDbDsId, Object.assign(new AcdsRecordColumn(), {
                name: CadFileDataStorage.acDbDsId, dataType: 10, handle: geometry.handle,
            }));
            record.columns.set(CadFileDataStorage.asmData, Object.assign(new AcdsRecordColumn(), {
                name: CadFileDataStorage.asmData, dataType: 15, data: geometry.acisData,
            }));
            this.records.push(record);
        }
    }
    addSchema(name, properties) {
        const schema = new AcdsSchema();
        schema.index = this.schemes.length;
        schema.name = name;
        schema.properties = properties.map(([name, type, propertyFlags]) => Object.assign(new AcdsSchemaProperty(), { name, type, propertyFlags }));
        this.schemes.push(schema);
    }
}
