'use strict';

const REGEX_PREV_KEYWORDS = new Set([
    'return', 'case', 'throw', 'typeof', 'void', 'delete',
    'in', 'instanceof', 'new', 'else', 'do', 'of', 'yield', 'await'
]);

const REGEX_PREV_CHARS = new Set([
    '=', '(', '[', ',', ':', ';', '!', '&', '|', '?', '{', '}', '~', '^', '+', '-', '*', '%', '<', '>'
]);

/**
 * Lexical JS comment stripper & safe line-preserving minifier.
 * Respects single/double strings, nested template literals (`...${...}...`), and regex literals.
 * Preserves newlines between non-empty lines so JavaScript ASI (Automatic Semicolon Insertion) is never broken.
 */
function minifyJs(code) {
    const src = String(code || '');
    const n = src.length;
    let out = '';
    let i = 0;

    // Track template-literal nesting: each entry is remaining brace depth inside `${ ... }`
    const tplBraceStack = [];
    let lastSigChar = '';
    let lastIdent = '';

    const canStartRegex = () => {
        if (!lastSigChar) return true;
        if (REGEX_PREV_CHARS.has(lastSigChar)) return true;
        if (lastIdent && REGEX_PREV_KEYWORDS.has(lastIdent)) return true;
        return false;
    };

    const isIdentChar = ch => /[A-Za-z0-9_$]/.test(ch);

    while (i < n) {
        const ch = src[i];
        const next = i + 1 < n ? src[i + 1] : '';

        // 1. Single-line comment // ...
        if (ch === '/' && next === '/') {
            i += 2;
            while (i < n && src[i] !== '\n' && src[i] !== '\r') i++;
            continue;
        }

        // 2. Multi-line block comment /* ... */
        if (ch === '/' && next === '*') {
            i += 2;
            let hadNewline = false;
            while (i < n) {
                if (src[i] === '\n' || src[i] === '\r') hadNewline = true;
                if (src[i] === '*' && i + 1 < n && src[i + 1] === '/') {
                    i += 2;
                    break;
                }
                i++;
            }
            out += hadNewline ? '\n' : ' ';
            continue;
        }

        // 3. String literal '...' or "..."
        if (ch === "'" || ch === '"') {
            const quote = ch;
            let buf = quote;
            i++;
            while (i < n) {
                const c = src[i];
                buf += c;
                if (c === '\\' && i + 1 < n) {
                    buf += src[i + 1];
                    i += 2;
                    continue;
                }
                i++;
                if (c === quote) break;
            }
            out += buf;
            lastSigChar = quote;
            lastIdent = '';
            continue;
        }

        // 4. Template literal `...` (with ${...} interpolation support)
        if (ch === '`') {
            let buf = '`';
            i++;
            while (i < n) {
                const c = src[i];
                if (c === '\\' && i + 1 < n) {
                    buf += c + src[i + 1];
                    i += 2;
                    continue;
                }
                if (c === '$' && i + 1 < n && src[i + 1] === '{') {
                    buf += '${';
                    i += 2;
                    tplBraceStack.push(1);
                    lastSigChar = '{';
                    lastIdent = '';
                    break;
                }
                buf += c;
                i++;
                if (c === '`') {
                    lastSigChar = '`';
                    lastIdent = '';
                    break;
                }
            }
            out += buf;
            continue;
        }

        // 5. Closing brace inside template literal `${ ... }`
        if (ch === '}' && tplBraceStack.length > 0) {
            const top = tplBraceStack[tplBraceStack.length - 1] - 1;
            if (top === 0) {
                tplBraceStack.pop();
                let buf = '}';
                i++;
                // Resume template literal body until closing ` or next ${
                while (i < n) {
                    const c = src[i];
                    if (c === '\\' && i + 1 < n) {
                        buf += c + src[i + 1];
                        i += 2;
                        continue;
                    }
                    if (c === '$' && i + 1 < n && src[i + 1] === '{') {
                        buf += '${';
                        i += 2;
                        tplBraceStack.push(1);
                        lastSigChar = '{';
                        lastIdent = '';
                        break;
                    }
                    buf += c;
                    i++;
                    if (c === '`') {
                        lastSigChar = '`';
                        lastIdent = '';
                        break;
                    }
                }
                out += buf;
                continue;
            } else {
                tplBraceStack[tplBraceStack.length - 1] = top;
            }
        } else if (ch === '{' && tplBraceStack.length > 0) {
            tplBraceStack[tplBraceStack.length - 1] += 1;
        }

        // 6. Regex literal /pattern/flags
        if (ch === '/' && canStartRegex()) {
            let buf = '/';
            let inClass = false;
            i++;
            while (i < n) {
                const c = src[i];
                buf += c;
                if (c === '\\' && i + 1 < n) {
                    buf += src[i + 1];
                    i += 2;
                    continue;
                }
                if (c === '[') inClass = true;
                else if (c === ']') inClass = false;
                i++;
                if (c === '/' && !inClass) {
                    while (i < n && /[a-z]/i.test(src[i])) {
                        buf += src[i];
                        i++;
                    }
                    break;
                }
            }
            out += buf;
            lastSigChar = '/';
            lastIdent = '';
            continue;
        }

        // 7. Identifiers / keywords
        if (/[A-Za-z_$]/.test(ch)) {
            let ident = ch;
            i++;
            while (i < n && isIdentChar(src[i])) {
                ident += src[i];
                i++;
            }
            out += ident;
            lastIdent = ident;
            lastSigChar = ident[ident.length - 1];
            continue;
        }

        // 8. Normal characters & whitespace
        out += ch;
        if (!/\s/.test(ch)) {
            lastSigChar = ch;
            lastIdent = '';
        }
        i++;
    }

    // Trim indentation & drop empty lines while keeping template literal multiline content intact
    // Only strip leading spaces/tabs on lines that are NOT inside backticks; safe quick pass:
    const lines = out.split(/\r?\n/);
    const cleaned = [];
    let inBacktick = false;
    for (const line of lines) {
        if (!inBacktick) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            cleaned.push(trimmed);
        } else {
            cleaned.push(line);
        }
        // Track odd unescaped backticks on line (outside strings/regexes)
        let esc = false;
        let q = '';
        for (let k = 0; k < line.length; k++) {
            const c = line[k];
            if (esc) { esc = false; continue; }
            if (c === '\\') { esc = true; continue; }
            if (inBacktick) {
                if (c === '`') inBacktick = false;
            } else if (q) {
                if (c === q) q = '';
            } else if (c === "'" || c === '"') {
                q = c;
            } else if (c === '`') {
                inBacktick = true;
            }
        }
    }
    return cleaned.join('\n');
}

function minifyCss(code) {
    return String(code || '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\r?\n+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .replace(/\s*([{};,])\s*/g, '$1')
        .replace(/:\s+/g, ':')
        .replace(/;}/g, '}')
        .trim();
}

function minifyHtml(html) {
    return String(html || '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/^[ \t]+/gm, '')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

module.exports = {
    minifyJs,
    minifyCss,
    minifyHtml
};
