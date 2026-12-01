export class CadReaderConfiguration {
    ignoreProxyGraphics = true;
    failsafe = true;
    /** @deprecated Unknown entity payloads are not a substitute for typed entity support. */
    keepUnknownEntities = false;
    /** @deprecated Unknown object payloads are not written by the writers. */
    keepUnknownNonGraphicalObjects = false;
}
