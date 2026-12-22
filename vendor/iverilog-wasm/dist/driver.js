export class DriverError extends Error {
    constructor(message) {
        super(message);
        this.name = 'DriverError';
    }
}
const WORK = '/work';
const BASE = '/base';
// Default compiler inputs, as native `iverilog *.v *.sv *.vl` would get them: headers (.vh, .svh) come in through
// `include only, so a header that is also included is not compiled twice.
export const isSource = (n) => /\.(v|sv|vl)$/i.test(n);
// Names the engine writes in /work itself: the compiled program and the driver's config files.
export const RESERVED = ['out.vvp', 'ivrlg', 'ivrlg2', 'ivrlh', 'ivrli'];
// -W classes -> flag letter (process_warning_switch). 'infloop' has no -Wno- form upstream.
const WARN = {
    anachronisms: 'n', 'floating-nets': 'f', implicit: 'i', 'implicit-dimensions': 'd', 'macro-replacement': 'R',
    portbind: 'p', 'select-range': 's', timescale: 't', infloop: 'l', 'sensitivity-entire-vector': 'v',
    'sensitivity-entire-array': 'a',
};
const WARN_ALL = ['anachronisms', 'implicit', 'implicit-dimensions', 'macro-replacement', 'portbind', 'select-range', 'timescale', 'sensitivity-entire-array'];
// process_generation: a table of "-g<name>" -> mutation, in the same terms as the C code.
const GEN_SET = {
    '1995': (g) => { g.generation = '1995'; },
    '2001': (g) => { g.generation = '2001'; },
    '2001-noconfig': (g) => { g.generation = '2001-noconfig'; },
    '2005': (g) => { g.generation = '2005'; },
    '2005-sv': (g) => { g.generation = '2005-sv'; },
    '2009': (g) => { g.generation = '2009'; },
    '2012': (g) => { g.generation = '2012'; },
    '1': (g) => { g.generation = '1995'; g.xtypes = 'no-xtypes'; g.icarus = 'no-icarus-misc'; },
    '2': (g) => { g.generation = '2001'; g.xtypes = 'no-xtypes'; g.icarus = 'no-icarus-misc'; },
    '2x': (g) => { g.generation = '2005'; g.xtypes = 'xtypes'; g.icarus = 'icarus-misc'; },
    'xtypes': (g) => { g.xtypes = 'xtypes'; },
    'no-xtypes': (g) => { g.xtypes = 'no-xtypes'; },
    'icarus-misc': (g) => { g.icarus = 'icarus-misc'; },
    'no-icarus-misc': (g) => { g.icarus = 'no-icarus-misc'; },
    'specify': (g) => { g.specify = 'specify'; },
    'no-specify': (g) => { g.specify = 'no-specify'; },
    'assertions': (g) => { g.assertions = 'assertions'; },
    'supported-assertions': (g) => { g.assertions = 'supported-assertions'; },
    'no-assertions': (g) => { g.assertions = 'no-assertions'; },
    'std-include': (g) => { g.stdInclude = true; },
    'no-std-include': (g) => { g.stdInclude = false; },
    'relative-include': (g) => { g.relInclude = true; },
    'no-relative-include': (g) => { g.relInclude = false; },
    'io-range-error': (g) => { g.ioRange = 'io-range-error'; },
    'no-io-range-error': (g) => { g.ioRange = 'no-io-range-error'; },
    'strict-ca-eval': (g) => { g.strictCa = 'strict-ca-eval'; },
    'no-strict-ca-eval': (g) => { g.strictCa = 'no-strict-ca-eval'; },
    'strict-expr-width': (g) => { g.strictExpr = 'strict-expr-width'; },
    'no-strict-expr-width': (g) => { g.strictExpr = 'no-strict-expr-width'; },
    'shared-loop-index': (g) => { g.sharedLoop = 'shared-loop-index'; },
    'no-shared-loop-index': (g) => { g.sharedLoop = 'no-shared-loop-index'; },
    'verilog-ams': (g) => { g.ams = 'verilog-ams'; },
    'no-verilog-ams': (g) => { g.ams = 'no-verilog-ams'; },
};
export function planCompile(opts) {
    const gen = {
        generation: '2005', specify: 'no-specify', assertions: 'assertions', xtypes: 'xtypes', ioRange: 'io-range-error',
        strictCa: 'no-strict-ca-eval', strictExpr: 'no-strict-expr-width', sharedLoop: 'shared-loop-index',
        ams: 'no-verilog-ams', icarus: 'icarus-misc', stdInclude: true, relInclude: false,
    };
    let warn = 'n';
    const defines = ['D:__ICARUS__=1']; // the -D / -I lines, in command-line order
    const roots = [];
    const flags = [...(opts.flags ?? [])];
    if (opts.top !== undefined)
        flags.push('-s', opts.top);
    for (let i = 0; i < flags.length; i++) {
        const f = flags[i];
        const letter = f[1];
        if (f[0] !== '-' || f.length < 2 || !'sDIgW'.includes(letter))
            throw new DriverError(`unsupported iverilog flag: ${f}`);
        let val = f.slice(2);
        if (val === '') {
            if (i + 1 >= flags.length)
                throw new DriverError(`flag ${f} needs an argument`);
            val = flags[++i];
        }
        if (letter === 's')
            roots.push(`root:${val}\n`);
        else if (letter === 'D')
            defines.push(`D:${val}`);
        else if (letter === 'I')
            defines.push(`I:${val}`);
        else if (letter === 'g') {
            const set = GEN_SET[val];
            if (!set)
                throw new DriverError(`unsupported iverilog flag: -g${val}`);
            set(gen);
        }
        else {
            const on = (name) => { if (!warn.includes(WARN[name]))
                warn += WARN[name]; };
            if (val === 'all')
                WARN_ALL.forEach(on);
            else if (WARN[val])
                on(val);
            // Native has no -Wno- branch for infloop or macro-replacement: it prints "Ignoring unknown warning class <name>"
            // on stderr and changes nothing. Accepted as no-ops here (stderr note not reproduced).
            else if (val === 'no-infloop' || val === 'no-macro-replacement') { /* no-op, as native */ }
            else if (val.startsWith('no-') && WARN[val.slice(3)])
                warn = warn.replace(WARN[val.slice(3)], '');
            else
                throw new DriverError(`unsupported iverilog flag: -W${val}`);
        }
    }
    if (opts.sources.length === 0)
        throw new DriverError('no source files');
    const ppFlag = warn.includes('R') ? '-Wredef-chg' : ''; // 'r' (macro-redefinition) is outside the supported subset
    if (gen.ams === 'verilog-ams')
        defines.push('D:__VAMS_ENABLE__=1');
    defines.push(`vhdlpp:${BASE}/vhdlpp`, 'vhdlpp-work:ivl_vhdl_work');
    if (gen.stdInclude)
        defines.push(`I:${BASE}/include`);
    defines.push(`relative include:${gen.relInclude}`);
    const g2 = `${WORK}/ivrlg2`;
    const g = `${WORK}/ivrlg`;
    const h = `${WORK}/ivrlh`;
    const ifile = `${WORK}/ivrli`;
    const newGen = ['2005', '2009', '2012'].includes(gen.generation);
    const mods = ['system', 'vhdl_sys', 'vhdl_textio'];
    if (newGen || gen.icarus === 'icarus-misc' || gen.ams === 'verilog-ams')
        mods.push('v2005_math');
    if (gen.ams === 'verilog-ams' || gen.icarus === 'icarus-misc')
        mods.push('va_math');
    if (['2005-sv', '2009', '2012'].includes(gen.generation))
        mods.push('v2009');
    const hfile = roots.join('') +
        `basedir:${BASE}\n` +
        mods.map((m) => `module:${BASE}/${m}.vpi\n`).join('') +
        [gen.generation, gen.specify, gen.assertions, gen.xtypes, gen.ioRange, gen.strictCa, gen.strictExpr, gen.sharedLoop, gen.ams, gen.icarus]
            .map((x) => `generation:${x}\n`).join('') +
        `warnings:${warn}\n` +
        'ignore_missing_modules:false\n' +
        `out:${WORK}/out.vvp\n` +
        'iwidth:32\nwidthcap:65536\n' +
        `ivlpp:${BASE}/ivlpp ${ppFlag} -L -F"${g2}" -P"${ifile}"\n`;
    return {
        ivlppArgs: ['-L', ...(ppFlag ? [ppFlag] : []), `-F${g2}`, `-f${g}`, `-p${ifile}`],
        ivlArgs: [`-C${h}`, `-C${BASE}/vvp.conf`, '--', '-'],
        configFiles: {
            [g2]: defines.join('\n') + '\n',
            [g]: opts.sources.join('\n') + '\n',
            [ifile]: '',
            [h]: hfile,
        },
    };
}
