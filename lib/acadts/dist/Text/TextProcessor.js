export class TextProcessor {
    static parse(text) {
        const groups = [];
        if (!text) {
            return { result: text, groups };
        }
        let sb = '';
        let index = 0;
        let openGroup = false;
        while (index < text.length) {
            const prev = index > 0 ? text[index - 1] : undefined;
            const current = text[index];
            const next = index + 1 < text.length ? text[index + 1] : undefined;
            if (current === '\\' && next !== undefined) {
                switch (next) {
                    case '}':
                    case '{':
                    case '\\':
                        sb += next;
                        index += 2;
                        break;
                    case 'A':
                    case 'Q':
                    case 'T':
                    case 'W':
                        index = TextProcessor._jump(text, index);
                        break;
                    case 'L':
                    case 'l':
                    case 'O':
                    case 'o':
                    case 'K':
                    case 'k':
                        index += 2;
                        break;
                    case '~':
                        sb += ' ';
                        index += 2;
                        break;
                    case 'S': {
                        const stacked = TextProcessor._processStacking(text, index);
                        sb += stacked.value;
                        index = stacked.end;
                        break;
                    }
                    case 'c':
                    case 'C':
                        index = TextProcessor._processColor(text, index);
                        break;
                    case 'f':
                    case 'F':
                        index = TextProcessor._processFont(text, index);
                        break;
                    case 'h':
                    case 'H':
                        index = TextProcessor._processHeight(text, index);
                        break;
                    case 'p':
                        index = TextProcessor._processJustification(text, index);
                        break;
                    case 'P':
                    case 'n':
                    case 'N':
                        sb += '\n';
                        index += 2;
                        break;
                    default:
                        index++;
                        break;
                }
            }
            else if (current === '{' && prev !== '\\') {
                openGroup = true;
                index++;
            }
            else if (current === '}' && prev !== '\\') {
                openGroup = false;
                index++;
            }
            else {
                sb += current;
                index++;
            }
        }
        return { result: sb, groups };
    }
    static unescape(text) {
        if (!text) {
            return text;
        }
        let sb = '';
        let index = 0;
        let openGroup = false;
        while (index < text.length) {
            let currIndex = text.indexOf('\\', index);
            if (currIndex <= 0) {
                let s = text.substring(index);
                if (openGroup && s.includes('}')) {
                    s = s.replace(/}/g, '');
                    openGroup = false;
                }
                sb += s;
                break;
            }
            const prev = text[currIndex - 1];
            const current = text[currIndex];
            const next = text[currIndex + 1];
            if (prev === '{') {
                currIndex--;
                openGroup = true;
            }
            if (currIndex > index) {
                let s = text.substring(index, currIndex);
                if (openGroup && s.includes('}')) {
                    s = s.replace(/}/g, '');
                    openGroup = false;
                }
                sb += s;
            }
            let f;
            switch (next) {
                case 'f':
                case 'F':
                    f = TextProcessor._processFont(text, currIndex);
                    currIndex = f;
                    break;
                case 'c':
                case 'C':
                    f = TextProcessor._processColor(text, currIndex);
                    currIndex = f;
                    break;
                case 'P':
                case 'n':
                    sb += '\n';
                    currIndex += 2;
                    break;
                case 'r':
                    break;
                case '}':
                case '{':
                case '\\':
                    sb += next;
                    break;
            }
            index = currIndex;
        }
        return sb;
    }
    static _processFont(text, start) {
        return TextProcessor._jump(text, start);
    }
    static _jump(text, start) {
        const end = text.indexOf(';', start);
        return end < 0 ? text.length : end + 1;
    }
    // \Snum^den;  \Snum/den;  \Snum#den;  ->  num/den
    static _processStacking(text, start) {
        let index = start + 2;
        let numerator = '';
        let denominator = '';
        let separated = false;
        while (index < text.length && text[index] !== ';') {
            let ch = text[index];
            if (ch === '\\' && index + 1 < text.length) {
                index++;
                ch = text[index];
            }
            else if (!separated && (ch === '^' || ch === '/' || ch === '#')) {
                separated = true;
                index++;
                continue;
            }
            if (separated) {
                denominator += ch;
            }
            else {
                numerator += ch;
            }
            index++;
        }
        return {
            value: separated ? `${numerator}/${denominator}` : numerator,
            end: index + 1,
        };
    }
    static _processColor(text, start) {
        return TextProcessor._jump(text, start);
    }
    static _processHeight(text, start) {
        return TextProcessor._jump(text, start);
    }
    static _processJustification(text, start) {
        return TextProcessor._jump(text, start);
    }
}
