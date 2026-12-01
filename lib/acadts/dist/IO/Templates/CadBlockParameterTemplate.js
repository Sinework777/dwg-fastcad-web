import { CadBlockElementTemplate } from './CadBlockElementTemplate.js';
export class CadBlockParameterTemplate extends CadBlockElementTemplate {
    get blockParameter() { return this.cadObject; }
    constructor(cadObject) {
        super(cadObject);
    }
}
