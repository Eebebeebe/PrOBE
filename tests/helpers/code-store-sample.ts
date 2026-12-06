/*
    A realistic program for the code-store import check (plan 3c.6). About
    5 KB, with the characters that stress a chunker: umlauts, emoji, tabs,
    quotes, backslashes, CRLF and LF line ends, and lines longer than the
    400-byte chunk. Deterministic, so the probe, the fixture and the tests all
    see the same bytes.
*/
export function sampleProgram(): string {
    const lines: string[] = [
        '-- Spurbau: Größe 3×3 · Fläche ✓ 🚂 Umlaute äöüÄÖÜß',
        'function gui() {\r\n\treturn { width: { type: "int" }, note: { type: "text" } }\r\n}',
    ]
    for (let i = 0; i < 64; i++) {
        const eol = i % 2 === 0 ? '\r\n' : '\n'
        lines.push(`\tconst row${i} = "C:\\\\tracks\\\\${i}\\\\ñ 🚉 'single' \\"double\\""${eol}`)
    }
    lines.push(`const longLine = "${'ö'.repeat(260)}" // one line, well past 400 bytes`)
    lines.push('let block = `multi\nline\ttemplate ${row0}`')
    lines.push('function instance(args) { return new Blueprint() }')
    return lines.join('\n')
}
