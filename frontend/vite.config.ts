import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const root = fileURLToPath(new URL('.', import.meta.url))
const sandboxContentSecurityPolicy = [
  "frame-ancestors 'self' https://*.pinet.com https://*.minepi.com",
  "connect-src 'self' https://socialchain.app https://api.minepi.com https://sdk.minepi.com ws://localhost:3000 ws://127.0.0.1:3000",
].join('; ')

function prerenderedPages(): Plugin {
  return {
    name: 'handoff-prerendered-pages',
    configureServer(server) {
      return () =>
        server.middlewares.use(async (req, res, next) => {
          try {
            const pathname = new URL(req.url || '/', 'http://localhost')
              .pathname
            if (['/privacy', '/profile', '/settings', '/privacy-policy', '/terms-of-use'].includes(pathname)) {
              res.statusCode = 308
              res.setHeader('Location', `${pathname}/`)
              res.end()
              return
            }
            const template = await server.transformIndexHtml(
              req.url || '/',
              await readFile(resolve(root, 'index.html'), 'utf8'),
            )
            const { render } = await server.ssrLoadModule(
              '/src/entry-server.tsx',
            )
            const page = render(pathname)
            const exportedError = [
              '/404.html',
              '/404/',
              '/404/index.html',
              '/_not-found/',
              '/_not-found/index.html',
            ].includes(pathname)
            res.statusCode = exportedError ? 200 : page.status
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            res.setHeader('Content-Security-Policy', sandboxContentSecurityPolicy)
            res.end(
              req.method === 'HEAD'
                ? undefined
                : template
                    .replace('<!--app-head-->', () => page.headHtml)
                    .replace('<!--app-html-->', () => page.appHtml)
                    .replace(/<title>.*?<\/title>/, (title) =>
                      page.title ? `<title>${page.title}</title>` : title,
                    ),
            )
          } catch (error) {
            server.ssrFixStacktrace(error as Error)
            next(error)
          }
        })
    },
  }
}

export default defineConfig({
  root,
  appType: 'custom',
  plugins: [react(), tailwindcss(), prerenderedPages()],
  resolve: { alias: { '@': resolve(root, 'src') } },
  server: {
    port: 3000,
    proxy: {
      '^/api/commerce(?:/|$)': {
        target: 'http://127.0.0.1:4311',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'out',
    emptyOutDir: true,
    target: ['chrome111', 'edge111', 'firefox111', 'safari16.4'],
    cssMinify: false,
  },
})
