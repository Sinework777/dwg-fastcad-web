export class CadWriterConfiguration {
    closeStream = true;
    resetDxfClasses = false;
    updateDimensionsInBlocks = false;
    updateDimensionsInModel = false;
    writeXData = true;
    /** Write the R2013+ DXF ACDSDATA section. Inline SAT and DWG output are unchanged. */
    writeACISData = true;
    writeXRecords = true;
    writeShapes = true;
    writeDynamicBlockData = false;
}
