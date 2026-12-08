import { bundleForPreview, type BundleFile } from './bundler'

function consoleBridge(runId?: string): string { return `
<script>
  (function () {
    let sent = 0;
    const send = (level, args) => {
      if (sent++ >= 200 && level !== 'ready' && level !== 'error') return;
      try {
        window.parent.postMessage(
          { source: 'codeide-preview', run_id: ${JSON.stringify(runId ?? '')}, level, text: args.slice(0,8).map(a => {
            try { return typeof a === 'string' ? a : JSON.stringify(a) } catch { return String(a) }
          }).join(' ').slice(0,1000) },
          '*'
        )
      } catch {}
    }
    ;['log', 'info', 'warn', 'error'].forEach((level) => {
      const orig = console[level]
      console[level] = (...args) => { send(level, args); orig.apply(console, args) }
    })
    window.addEventListener('error', (e) => send('error', [e.message ? e.message + ' (line ' + e.lineno + ')' : 'Resource load error']), true)
    window.addEventListener('securitypolicyviolation', (e) => send('error', ['Preview policy blocked: ' + e.violatedDirective]))
    window.addEventListener('unhandledrejection', (e) => send('error', ['Unhandled rejection: ' + e.reason]))
    window.addEventListener('load', () => send('ready', ['document load observed']), {once:true})
  })()
</script>
` }

const CONSOLE_BRIDGE = consoleBridge()
const SCRIPT_SRC_RE = /<script[^>]*\ssrc=["']((?:\.\/|\/)?[A-Za-z0-9_.\/-]+)["'][^>]*><\/script>/gi

/** Builds an ES import map that points bare npm package roots at esm.sh. */
function importMap(packages: string[]): string {
  if (packages.length === 0) return ''
  const imports: Record<string, string> = {}
  for (const pkg of packages) {
    imports[pkg] = `https://esm.sh/${pkg}`
    imports[`${pkg}/`] = `https://esm.sh/${pkg}/`
  }
  return `<script type="importmap">${JSON.stringify({ imports })}</script>`
}

/** Builds a preview document that runs Python on-device via Pyodide (WASM). */
function buildPythonDoc(entryPath: string, files: BundleFile[]): string {
  const pyFiles: Record<string, string> = {}
  for (const file of files) {
    if (file.path.endsWith('.py')) pyFiles[file.path.split('/').pop() as string] = file.content
  }
  const entryName = entryPath.split('/').pop() as string
  const payload = JSON.stringify({ files: pyFiles, entry: entryName })
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    ${CONSOLE_BRIDGE}
    <script src="https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js"></script>
    <style>body{font-family:-apple-system,sans-serif;margin:0;padding:12px;background:#0b0d12;color:#e8e8ef}</style>
  </head>
  <body>
    <script type="module">
      const data = ${payload}
      console.log('Python ачааллаж байна... (эхний удаа хэдэн секунд болно)')
      async function main() {
        try {
          const pyodide = await loadPyodide()
          pyodide.setStdout({ batched: (s) => console.log(s) })
          pyodide.setStderr({ batched: (s) => console.error(s) })
          for (const [name, content] of Object.entries(data.files)) pyodide.FS.writeFile(name, content)
          await pyodide.runPythonAsync(data.files[data.entry])
        } catch (err) {
          console.error(String(err))
        }
      }
      main()
    </script>
  </body>
</html>`
}

/** Builds the full HTML document to load into the sandboxed preview iframe. */
export async function buildPreviewDoc(entryPath: string, files: BundleFile[], options?: { runId: string; localOnly: boolean }): Promise<string> {
  if (options?.localOnly && entryPath.endsWith('.py')) throw new Error('Automatic preview supports browser code only')
  const checkPackages = (packages: string[]) => { if (options?.localOnly && packages.length) throw new Error('Automatic preview requires local dependencies; external packages are disabled') }
  const scriptCode = (code: string) => code.replace(/<\/script/gi, '<\\/script')
  if (entryPath.endsWith('.py')) {
    return buildPythonDoc(entryPath, files)
  }

  if (entryPath.endsWith('.html')) {
    const fileMap = new Map(files.map((f) => [f.path, f.content]))
    const raw = fileMap.get(entryPath)
    if (raw === undefined) throw new Error('Preview entry not found')
    const dir = entryPath.slice(0, entryPath.lastIndexOf('/')) || ''

    let html = raw
    const resolve = (src: string) => { const parts: string[] = []; for (const segment of (src.startsWith('/') ? src : dir + '/' + src).split('/')) { if (segment === '..') parts.pop(); else if (segment && segment !== '.') parts.push(segment) } return '/' + parts.join('/') }
    html = html.replace(/<link\b[^>]*>/gi, tag => {
      if (!/\brel=["']stylesheet["']/i.test(tag)) return tag
      const href = /\bhref=["']([^"']+)["']/i.exec(tag)?.[1]
      if (!href || /^[a-z]+:|^\/\//i.test(href)) return tag
      const path = resolve(href)
      const css = fileMap.get(path)
      if (css === undefined) { if (options?.localOnly) throw new Error('Stylesheet missing: ' + path); return tag }
      return '<style>' + css.replace(/<\/style/gi,'<\\/style') + '</style>'
    })
    const allPackages = new Set<string>()
    const matches = [...raw.matchAll(SCRIPT_SRC_RE)]
    for (const m of matches) {
      const src = m[1]
      const resolved = resolve(src)
      let script: string
      try {
        const result = await bundleForPreview(resolved, files)
        checkPackages(result.packages)
        result.packages.forEach((pkg) => allPackages.add(pkg))
        script = `<script type="module">${scriptCode(result.code)}</script>`
      } catch (err) {
        if (options?.localOnly) throw err
        script = `<script>console.error(${JSON.stringify(`Bundle error in ${resolved}: ${String(err)}`)})</script>`
      }
      html = html.replace(m[0], script)
    }
    return injectHead(html, importMap([...allPackages]), options)
  }

  let scriptTag: string
  let map = ''
  try {
    const result = await bundleForPreview(entryPath, files)
    checkPackages(result.packages)
    map = importMap(result.packages)
    scriptTag = `<script type="module">${scriptCode(result.code)}</script>`
  } catch (err) {
    if (options?.localOnly) throw err
    scriptTag = `<script>console.error(${JSON.stringify(`Bundle error: ${String(err)}`)})</script>`
  }
  return injectHead(
    `<!doctype html>
<html>
  <head><meta charset="utf-8" /><style>body{font-family:-apple-system,sans-serif;margin:0;padding:12px;background:#0b0d12;color:#e8e8ef}</style></head>
  <body>
    <div id="root"></div>
    ${scriptTag}
  </body>
</html>`,
    map,
    options,
  )
}

/** Injects the console bridge and (import map) into <head>, in the right order. */
function injectHead(html: string, extra: string, options?: { runId: string; localOnly: boolean }): string {
  if (options?.localOnly) {
    // CSP is first, before any user content; no same-origin, forms, popups or external subresources.
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'">`
    return '<!doctype html>' + csp + consoleBridge(options.runId) + html.replace(/^\s*<!doctype[^>]*>/i,'')
  }
  const head = `${CONSOLE_BRIDGE}${extra}`
  if (html.includes('<head>')) return html.replace('<head>', `<head>${head}`)
  return head + html
}
