import { Entity } from './Entity.js';
import { DxfSubclassMarker } from '../DxfSubclassMarker.js';
import { BoundingBox } from '../Math/BoundingBox.js';
import { Color } from '../Color.js';
import { XYZ } from '../Math/XYZ.js';
export class ModelerGeometryWire {
    acisIndex = 0;
    applyTransformPresent = false;
    color = Color.byLayer;
    hasRotation = false;
    hasShear = false;
    points = [];
    scale = 0;
    selectionMarker = 0;
    translation = new XYZ(0, 0, 0);
    type = 0;
    xAxis = new XYZ(0, 0, 0);
    yAxis = new XYZ(0, 0, 0);
    zAxis = new XYZ(0, 0, 0);
    /** @internal */
    hasReflection = false;
}
export class ModelerGeometrySilhouette {
    viewportDirectionFromTarget = new XYZ(0, 0, 0);
    viewportId = 0;
    viewportPerspective = false;
    viewportTarget = new XYZ(0, 0, 0);
    viewportUpDirection = new XYZ(0, 0, 0);
    wires = [];
}
export class ModelerGeometry extends Entity {
    point = new XYZ(0, 0, 0);
    silhouettes = [];
    get subclassMarker() {
        return DxfSubclassMarker.modelerGeometry;
    }
    wires = [];
    /** @internal */
    _guid = '';
    get guid() {
        if (this._guid)
            return this._guid;
        if (!(this.revisionMajor || this.revisionMinor1 || this.revisionMinor2 || this.revisionBytes.some(byte => byte !== 0)))
            return '';
        const hex = (value, length) => (value >>> 0).toString(16).padStart(length, '0');
        const tail = [...this.revisionBytes].map(byte => hex(byte, 2)).join('');
        return `{${hex(this.revisionMajor, 8)}-${hex(this.revisionMinor1, 4)}-${hex(this.revisionMinor2, 4)}-${tail.slice(0, 4)}-${tail.slice(4)}}`;
    }
    set guid(value) {
        if (!value)
            value = '{00000000-0000-0000-0000-000000000000}';
        this._guid = value;
        const match = /^\{?([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\}?$/i.exec(value);
        if (!match)
            return;
        this.revisionMajor = parseInt(match[1], 16);
        this.revisionMinor1 = parseInt(match[2], 16);
        this.revisionMinor2 = parseInt(match[3], 16);
        const tail = match[4] + match[5];
        this.revisionBytes = Uint8Array.from({ length: 8 }, (_, i) => parseInt(tail.slice(i * 2, i * 2 + 2), 16));
        this.revisionGuidPresent = !!(this.revisionMajor || this.revisionMinor1 || this.revisionMinor2 || this.revisionBytes.some(byte => byte !== 0));
        if (!this.revisionGuidPresent)
            this._guid = '';
    }
    /** @internal */ acisTextEncoded = null;
    modelerFormatVersion = 1;
    get hasWireframeData() { return this.wires.length > 0 || this.silhouettes.length > 0; }
    /** Undocumented bit preceding the inline ACIS version; retain it when rewriting. */
    modelerDataFlag = null;
    materialMappings = [];
    revisionGuidPresent = false;
    revisionMajor = 0;
    revisionMinor1 = 0;
    revisionMinor2 = 0;
    revisionBytes = new Uint8Array(8);
    revisionEndMarker = 0;
    /** Raw SAT/SAB modeler payload when it is stored inline in the entity. */
    binaryData = new Uint8Array(0);
    get acisData() { return this.binaryData; }
    set acisData(value) { this.binaryData = value; }
    get isBinaryAcisData() {
        return ['ACIS BinaryFile', 'ASM BinaryFile'].some(signature => this.binaryData.length >= signature.length &&
            [...signature].every((character, i) => this.binaryData[i] === character.charCodeAt(0)));
    }
    getAcisText() {
        if (this.binaryData.length === 0 || this.isBinaryAcisData)
            return null;
        return new TextDecoder('ascii').decode(this.binaryData);
    }
    proprietaryData = '';
    applyTransform(transform) {
        this.point = this.applyTransformToPoint(transform, this.point);
        for (const wire of this.wires) {
            wire.points = wire.points.map((point) => this.applyTransformToPoint(transform, point));
            wire.translation = this.applyTransformToPoint(transform, wire.translation);
            wire.xAxis = this.applyTransformToVector(transform, wire.xAxis);
            wire.yAxis = this.applyTransformToVector(transform, wire.yAxis);
            wire.zAxis = this.applyTransformToVector(transform, wire.zAxis);
        }
        for (const silhouette of this.silhouettes) {
            silhouette.viewportDirectionFromTarget = this.applyTransformToVector(transform, silhouette.viewportDirectionFromTarget);
            silhouette.viewportTarget = this.applyTransformToPoint(transform, silhouette.viewportTarget);
            silhouette.viewportUpDirection = this.applyTransformToVector(transform, silhouette.viewportUpDirection);
            for (const wire of silhouette.wires) {
                wire.points = wire.points.map((point) => this.applyTransformToPoint(transform, point));
                wire.translation = this.applyTransformToPoint(transform, wire.translation);
                wire.xAxis = this.applyTransformToVector(transform, wire.xAxis);
                wire.yAxis = this.applyTransformToVector(transform, wire.yAxis);
                wire.zAxis = this.applyTransformToVector(transform, wire.zAxis);
            }
        }
    }
    getBoundingBox() {
        const points = [this.point];
        for (const wire of this.wires) {
            points.push(...wire.points);
        }
        for (const silhouette of this.silhouettes) {
            points.push(silhouette.viewportTarget);
            for (const wire of silhouette.wires) {
                points.push(...wire.points);
            }
        }
        return BoundingBox.fromPoints(points);
    }
}
