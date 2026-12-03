import { readFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { dirname, resolve } from 'node:path'
import { defineConfig } from 'tsdown'
import ts from 'typescript'

const clientExternals = new Set([
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-primitives',
  'react',
  'react/jsx-runtime',
  'zod',
])

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    platform: 'node',
    format: 'esm',
    target: 'es2024',
    outDir: 'lib',
    fixedExtension: false,
    clean: false,
    dts: false,
    plugins: [{
      name: 'auto-todo-standard-decorators',
      transform(code, id) {
        if (!/[\\/]src[\\/]index\.ts$/.test(id)) return
        const result = ts.transpileModule(code, {
          fileName: id,
          compilerOptions: {
            target: ts.ScriptTarget.ES2024,
            module: ts.ModuleKind.ESNext,
            sourceMap: true,
          },
        })
        return { code: result.outputText, map: result.sourceMapText }
      },
    }],
  },
  {
    entry: { client: 'src/client/index.ts' },
    platform: 'browser',
    format: 'cjs',
    target: 'es2024',
    outDir: 'lib',
    fixedExtension: false,
    clean: false,
    dts: false,
    minify: true,
    deps: {
      neverBundle: [...clientExternals],
      alwaysBundle: id => !isBuiltin(id) && !clientExternals.has(id),
    },
    outputOptions: {
      codeSplitting: false,
      entryFileNames: 'client.js',
      banner: 'window.__ModuleLoader__.load({id:"dsh-auto-todo",factory:require=>{',
      intro: 'var module={exports:{}};var exports=module.exports;',
      footer: 'return module.exports;}});',
    },
    plugins: [{
      name: 'auto-todo-inline-css',
      resolveId(source, importer) {
        if (importer && source.endsWith('.css?inline')) {
          return '\0auto-todo-css:' + resolve(dirname(importer), source.slice(0, -7)) + '.mjs'
        }
      },
      async load(id) {
        if (!id.startsWith('\0auto-todo-css:')) return
        const file = id.slice('\0auto-todo-css:'.length, -4)
        this.addWatchFile(file)
        return 'export default ' + JSON.stringify(await readFile(file, 'utf8'))
      },
      generateBundle(_options, bundle) {
        const client = bundle['client.js']
        if (Object.keys(bundle).length !== 1 || client?.type !== 'chunk' ||
            client.dynamicImports.length || client.imports.some(id => !clientExternals.has(id))) {
          throw new Error('Unexpected Auto Todo client output: ' + JSON.stringify(Object.values(bundle).map(output =>
            output.type === 'chunk' ? [output.fileName, output.imports, output.dynamicImports] : output.fileName)))
        }
      },
    }],
  },
])
