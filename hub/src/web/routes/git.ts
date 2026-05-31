import { Hono } from 'hono'
import { z } from 'zod'
import { homedir } from 'node:os'
import { readFile } from 'node:fs/promises'
import { basename, dirname, join, posix, resolve, sep } from 'node:path'
import type { SyncEngine } from '../../sync/syncEngine'
import type { WebAppEnv } from '../middleware/auth'
import { requireSessionFromParam, requireSyncEngine } from './guards'

const fileSearchSchema = z.object({
    query: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(500).optional()
})

const directorySchema = z.object({
    path: z.string().optional()
})

const filePathSchema = z.object({
    path: z.string().min(1)
})

const generatedImageSchema = z.object({
    imageId: z.string().min(1)
})

function parseBooleanParam(value: string | undefined): boolean | undefined {
    if (value === 'true') return true
    if (value === 'false') return false
    return undefined
}

async function runRpc<T>(fn: () => Promise<T>): Promise<T | { success: false; error: string }> {
    try {
        return await fn()
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : String(error) }
    }
}

const IMAGE_FILE_RE = /\.(?:png|jpe?g|webp|gif|avif|bmp)$/i
const LISTING_FILE_RE = /(?:listing|文案).*\.(?:md|txt)$/i

type ZipEntry = {
    name: string
    data: Uint8Array
}

type ArtifactFile = {
    path: string
    root: string
}

function isInsideHome(absPath: string): boolean {
    const home = resolve(homedir())
    const homeWithSep = home.endsWith(sep) ? home : home + sep
    return absPath === home || absPath.startsWith(homeWithSep)
}

async function readLocalArtifactFile(root: string, filePath: string): Promise<Uint8Array | null> {
    const absPath = resolve(root, filePath)
    if (!isInsideHome(absPath)) return null

    try {
        return new Uint8Array(await readFile(absPath))
    } catch {
        return null
    }
}

function crc32(bytes: Uint8Array): number {
    let crc = 0xffffffff
    for (const byte of bytes) {
        crc ^= byte
        for (let i = 0; i < 8; i += 1) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
        }
    }
    return (crc ^ 0xffffffff) >>> 0
}

function writeUint16LE(target: Uint8Array, offset: number, value: number): void {
    target[offset] = value & 0xff
    target[offset + 1] = (value >>> 8) & 0xff
}

function writeUint32LE(target: Uint8Array, offset: number, value: number): void {
    target[offset] = value & 0xff
    target[offset + 1] = (value >>> 8) & 0xff
    target[offset + 2] = (value >>> 16) & 0xff
    target[offset + 3] = (value >>> 24) & 0xff
}

function dosDateTime(date = new Date()): { time: number; date: number } {
    const year = Math.max(1980, date.getFullYear())
    return {
        time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
        date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
    }
}

function createZip(entries: ZipEntry[]): Uint8Array {
    const encoder = new TextEncoder()
    const { time, date } = dosDateTime()
    const localParts: Uint8Array[] = []
    const centralParts: Uint8Array[] = []
    let offset = 0

    for (const entry of entries) {
        const nameBytes = encoder.encode(entry.name)
        const checksum = crc32(entry.data)
        const size = entry.data.byteLength

        const localHeader = new Uint8Array(30 + nameBytes.byteLength)
        writeUint32LE(localHeader, 0, 0x04034b50)
        writeUint16LE(localHeader, 4, 20)
        writeUint16LE(localHeader, 6, 0)
        writeUint16LE(localHeader, 8, 0)
        writeUint16LE(localHeader, 10, time)
        writeUint16LE(localHeader, 12, date)
        writeUint32LE(localHeader, 14, checksum)
        writeUint32LE(localHeader, 18, size)
        writeUint32LE(localHeader, 22, size)
        writeUint16LE(localHeader, 26, nameBytes.byteLength)
        writeUint16LE(localHeader, 28, 0)
        localHeader.set(nameBytes, 30)
        localParts.push(localHeader, entry.data)

        const centralHeader = new Uint8Array(46 + nameBytes.byteLength)
        writeUint32LE(centralHeader, 0, 0x02014b50)
        writeUint16LE(centralHeader, 4, 20)
        writeUint16LE(centralHeader, 6, 20)
        writeUint16LE(centralHeader, 8, 0)
        writeUint16LE(centralHeader, 10, 0)
        writeUint16LE(centralHeader, 12, time)
        writeUint16LE(centralHeader, 14, date)
        writeUint32LE(centralHeader, 16, checksum)
        writeUint32LE(centralHeader, 20, size)
        writeUint32LE(centralHeader, 24, size)
        writeUint16LE(centralHeader, 28, nameBytes.byteLength)
        writeUint16LE(centralHeader, 30, 0)
        writeUint16LE(centralHeader, 32, 0)
        writeUint16LE(centralHeader, 34, 0)
        writeUint16LE(centralHeader, 36, 0)
        writeUint32LE(centralHeader, 38, 0)
        writeUint32LE(centralHeader, 42, offset)
        centralHeader.set(nameBytes, 46)
        centralParts.push(centralHeader)

        offset += localHeader.byteLength + entry.data.byteLength
    }

    const centralSize = centralParts.reduce((sum, part) => sum + part.byteLength, 0)
    const endRecord = new Uint8Array(22)
    writeUint32LE(endRecord, 0, 0x06054b50)
    writeUint16LE(endRecord, 4, 0)
    writeUint16LE(endRecord, 6, 0)
    writeUint16LE(endRecord, 8, entries.length)
    writeUint16LE(endRecord, 10, entries.length)
    writeUint32LE(endRecord, 12, centralSize)
    writeUint32LE(endRecord, 16, offset)
    writeUint16LE(endRecord, 20, 0)

    const totalSize = offset + centralSize + endRecord.byteLength
    const zip = new Uint8Array(totalSize)
    let cursor = 0
    for (const part of [...localParts, ...centralParts, endRecord]) {
        zip.set(part, cursor)
        cursor += part.byteLength
    }
    return zip
}

function collectStrings(value: unknown, out: string[] = []): string[] {
    if (typeof value === 'string') {
        out.push(value)
        return out
    }
    if (Array.isArray(value)) {
        for (const item of value) collectStrings(item, out)
        return out
    }
    if (value && typeof value === 'object') {
        for (const item of Object.values(value)) collectStrings(item, out)
    }
    return out
}

function normalizeWorkspacePath(rawPath: string, sessionPath: string): string | null {
    const trimmed = rawPath.trim().replace(/^`+|`+$/g, '')
    const marker = '/image/'
    if (trimmed.startsWith('image/')) return trimmed
    if (trimmed.startsWith(`${sessionPath}/`)) return trimmed.slice(sessionPath.length + 1)
    const markerIndex = trimmed.indexOf(marker)
    if (markerIndex >= 0) return `image/${trimmed.slice(markerIndex + marker.length)}`
    return null
}

function inferProductDir(text: string, sessionPath: string): string | null {
    const pathRe = /(?:`|")?((?:\/[^\s`"']+\/)?image\/[^\s`"']+\.(?:png|jpe?g|webp|gif|avif|bmp|md|txt))(?:`|")?/gi
    const matches = Array.from(text.matchAll(pathRe))
        .map((match) => normalizeWorkspacePath(match[1], sessionPath))
        .filter((path): path is string => Boolean(path))

    for (let i = matches.length - 1; i >= 0; i -= 1) {
        const parts = matches[i].split('/')
        if (parts.length >= 3 && parts[0] === 'image') {
            return parts.slice(0, -1).join('/')
        }
    }
    return null
}

function sanitizeZipSegment(value: string): string {
    return value.replace(/[\\/:*?"<>|]/g, '_').trim() || 'artifacts'
}

function createAttachmentDisposition(fileName: string): string {
    const fallback = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
    return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
}

function getImageArtifactKind(filePath: string): { label: string; rank: number } {
    const fileName = basename(filePath).toLowerCase()
    if (/_main(?:_|\.|$)/.test(fileName)) return { label: '主图', rank: 10 }
    if (/_sub(?:_|\.|$)/.test(fileName)) return { label: '副图', rank: 20 }
    if (/_lifestyle(?:_|\.|$)/.test(fileName)) return { label: '场景图', rank: 30 }
    if (/_4grid(?:_|\.|$)/.test(fileName)) return { label: '四宫格', rank: 40 }
    if (/_aplus(?:_|\.|$)/.test(fileName)) return { label: 'A+图', rank: 50 }
    if (/_desc(?:_|\.|$)/.test(fileName)) return { label: '描述图', rank: 60 }
    return { label: '图片', rank: 90 }
}

function getImageArtifactName(filePath: string, counters: Map<string, number>): string {
    const { label } = getImageArtifactKind(filePath)
    const next = (counters.get(label) ?? 0) + 1
    counters.set(label, next)
    const fileName = basename(filePath)
    const dotIndex = fileName.lastIndexOf('.')
    const ext = dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : ''
    return `${label}_${String(next).padStart(2, '0')}${ext}`
}

function stripMarkdownFences(text: string): string {
    return text
        .replace(/```[\s\S]*?```/g, (block) => block.replace(/^```[a-zA-Z0-9_-]*\n?|\n?```$/g, ''))
        .replace(/!\[[^\]]*]\([^)]+\)/g, '')
        .replace(/\[([^\]]+)]\([^)]+\)/g, '$1')
}

export function createGitRoutes(getSyncEngine: () => SyncEngine | null): Hono<WebAppEnv> {
    const app = new Hono<WebAppEnv>()

    app.get('/sessions/:id/git-status', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const sessionPath = sessionResult.session.metadata?.path
        if (!sessionPath) {
            return c.json({ success: false, error: 'Session path not available' })
        }

        const result = await runRpc(() => engine.getGitStatus(sessionResult.sessionId, sessionPath))
        return c.json(result)
    })

    app.get('/sessions/:id/git-diff-numstat', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const sessionPath = sessionResult.session.metadata?.path
        if (!sessionPath) {
            return c.json({ success: false, error: 'Session path not available' })
        }

        const staged = parseBooleanParam(c.req.query('staged'))
        const result = await runRpc(() => engine.getGitDiffNumstat(sessionResult.sessionId, { cwd: sessionPath, staged }))
        return c.json(result)
    })

    app.get('/sessions/:id/git-diff-file', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const sessionPath = sessionResult.session.metadata?.path
        if (!sessionPath) {
            return c.json({ success: false, error: 'Session path not available' })
        }

        const parsed = filePathSchema.safeParse(c.req.query())
        if (!parsed.success) {
            return c.json({ error: 'Invalid file path' }, 400)
        }

        const staged = parseBooleanParam(c.req.query('staged'))
        const result = await runRpc(() => engine.getGitDiffFile(sessionResult.sessionId, {
            cwd: sessionPath,
            filePath: parsed.data.path,
            staged
        }))
        return c.json(result)
    })

    app.get('/sessions/:id/file', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const sessionPath = sessionResult.session.metadata?.path
        if (!sessionPath) {
            return c.json({ success: false, error: 'Session path not available' })
        }

        const parsed = filePathSchema.safeParse(c.req.query())
        if (!parsed.success) {
            return c.json({ error: 'Invalid file path' }, 400)
        }

        const result = await runRpc(() => engine.readSessionFile(sessionResult.sessionId, parsed.data.path))
        return c.json(result)
    })

    app.get('/sessions/:id/file-binary', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const parsed = filePathSchema.safeParse(c.req.query())
        if (!parsed.success) {
            return c.json({ error: 'Invalid file path' }, 400)
        }

        const fileName = parsed.data.path.split('/').pop() ?? 'file'
        const ext = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.')).toLowerCase() : ''
        const imageExt = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.bmp', '.ico'])
        const mimeByExt: Record<string, string> = {
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.gif': 'image/gif',
            '.webp': 'image/webp',
            '.svg': 'image/svg+xml',
            '.avif': 'image/avif',
            '.bmp': 'image/bmp',
            '.ico': 'image/x-icon'
        }

        // For image extensions, prefer readImageFile RPC which allows paths
        // anywhere under $HOME (skills often write to ~/outimage/, not the
        // session cwd). Fall back to readFile (session-cwd-scoped) for any
        // other file type or if the looser handler fails.
        let mimeType = mimeByExt[ext] ?? 'application/octet-stream'
        let result: { success: boolean; content?: string; mimeType?: string; error?: string }
        if (imageExt.has(ext)) {
            result = await runRpc(() => engine.readSessionImageFile(sessionResult.sessionId, parsed.data.path))
            if (result.success && result.content) {
                if (result.mimeType) mimeType = result.mimeType
            } else {
                result = await runRpc(() => engine.readSessionFile(sessionResult.sessionId, parsed.data.path))
            }
        } else {
            result = await runRpc(() => engine.readSessionFile(sessionResult.sessionId, parsed.data.path))
        }

        if (!result.success || !result.content) {
            return c.json({ success: false, error: result.error ?? 'File not found' }, 404)
        }

        const bytes = Uint8Array.from(Buffer.from(result.content, 'base64'))
        return c.body(bytes, 200, {
            'Content-Type': mimeType,
            'Content-Disposition': `inline; filename="${encodeURIComponent(fileName)}"`,
            'Cache-Control': 'no-store'
        })
    })

    app.get('/sessions/:id/generated-images/:imageId', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const parsed = generatedImageSchema.safeParse(c.req.param())
        if (!parsed.success) {
            return c.json({ error: 'Invalid generated image id' }, 400)
        }

        const result = await runRpc(() => engine.readGeneratedImage(sessionResult.sessionId, parsed.data.imageId))
        if (!result.success || !result.content) {
            return c.json({ success: false, error: result.error ?? 'Generated image not found' }, 404)
        }

        const bytes = Uint8Array.from(Buffer.from(result.content, 'base64'))
        return c.body(bytes, 200, {
            'Content-Type': result.mimeType ?? 'application/octet-stream',
            'Content-Disposition': `inline; filename="${encodeURIComponent(result.fileName ?? 'generated-image')}"`,
            'Cache-Control': 'no-store'
        })
    })

    app.get('/sessions/:id/artifacts', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const sessionPath = sessionResult.session.metadata?.path
        if (!sessionPath) {
            return c.json({ success: false, error: 'Session path not available' }, 400)
        }

        const messages = engine.getMessagesPage(sessionResult.sessionId, {
            limit: 200,
            beforeSeq: null
        }).messages
        const conversationText = messages
            .flatMap((message) => collectStrings(message.content))
            .join('\n')

        const scanRoots = Array.from(new Set([sessionPath, dirname(sessionPath)]))
        const allFiles: ArtifactFile[] = []
        for (const root of scanRoots) {
            const listed = await runRpc(() => engine.runRipgrep(
                sessionResult.sessionId,
                ['--files', 'image'],
                root
            ))
            if (!listed.success) continue
            for (const line of (listed.stdout ?? '').split('\n')) {
                const filePath = line.trim()
                if (filePath) allFiles.push({ path: filePath, root })
            }
        }

        let productDir = inferProductDir(conversationText, sessionPath)
        if (!productDir) {
            const listingFile = allFiles
                .filter((file) => file.path.startsWith('image/') && LISTING_FILE_RE.test(file.path))
                .sort((a, b) => a.path.localeCompare(b.path))
                .at(-1)
            if (listingFile) productDir = listingFile.path.split('/').slice(0, -1).join('/')
        }
        if (!productDir) {
            const imageFile = allFiles
                .filter((file) => file.path.startsWith('image/') && IMAGE_FILE_RE.test(file.path))
                .sort((a, b) => a.path.localeCompare(b.path))
                .at(-1)
            if (imageFile) productDir = imageFile.path.split('/').slice(0, -1).join('/')
        }

        if (!productDir) {
            return c.json({ success: false, error: 'No product artifacts found for this session' }, 404)
        }

        const productName = sanitizeZipSegment(productDir.split('/').pop() ?? 'artifacts')
        const productFiles = allFiles
            .filter((file) => file.path === productDir || file.path.startsWith(`${productDir}/`))
            .sort((a, b) => a.path.localeCompare(b.path))

        const imageFiles = productFiles
            .filter((file) => IMAGE_FILE_RE.test(file.path))
            .sort((a, b) => {
                const kindDiff = getImageArtifactKind(a.path).rank - getImageArtifactKind(b.path).rank
                return kindDiff || a.path.localeCompare(b.path)
            })
        const entries: ZipEntry[] = []
        const seen = new Set<string>()
        const imageNameCounters = new Map<string, number>()

        for (const file of imageFiles) {
            let data = await readLocalArtifactFile(file.root, file.path)
            if (!data) {
                const absolutePath = join(file.root, file.path)
                let result = await runRpc(() => engine.readSessionImageFile(sessionResult.sessionId, absolutePath))
                if (!result.success || !result.content) {
                    result = await runRpc(() => engine.readSessionImageFile(sessionResult.sessionId, file.path))
                }
                if (!result.success || !result.content) {
                    result = await runRpc(() => engine.readSessionFile(sessionResult.sessionId, file.path))
                }
                if (result.success && result.content) {
                    data = Uint8Array.from(Buffer.from(result.content, 'base64'))
                }
            }
            if (!data) continue
            const zipName = posix.join(productName, 'image', getImageArtifactName(file.path, imageNameCounters))
            if (seen.has(zipName)) continue
            seen.add(zipName)
            entries.push({
                name: zipName,
                data
            })
        }

        let listingText = ''
        const listingFile = productFiles.find((file) => LISTING_FILE_RE.test(file.path))
        if (listingFile) {
            const localListing = await readLocalArtifactFile(listingFile.root, listingFile.path)
            if (localListing) {
                listingText = Buffer.from(localListing).toString('utf8')
            } else {
                const result = await runRpc(() => engine.readSessionFile(sessionResult.sessionId, listingFile.path))
                if (result.success && result.content) {
                    listingText = Buffer.from(result.content, 'base64').toString('utf8')
                }
            }
        }
        if (!listingText) {
            const assistantLikeMessages = messages
                .map((message) => collectStrings(message.content).join('\n'))
                .filter((text) => /Title|Bullet Points|Description|Search Terms|Listing/i.test(text))
            listingText = stripMarkdownFences(assistantLikeMessages.at(-1) ?? conversationText)
        }
        if (listingText.trim()) {
            entries.unshift({
                name: posix.join(productName, `${productName}.txt`),
                data: new TextEncoder().encode(stripMarkdownFences(listingText).trim() + '\n')
            })
        }

        if (entries.length === 0) {
            return c.json({ success: false, error: 'No downloadable artifacts found' }, 404)
        }

        const zip = createZip(entries)
        const zipBuffer = new ArrayBuffer(zip.byteLength)
        new Uint8Array(zipBuffer).set(zip)
        const fileName = `${productName}.zip`
        return new Response(zipBuffer, {
            status: 200,
            headers: {
                'Content-Type': 'application/zip',
                'Content-Disposition': createAttachmentDisposition(fileName),
                'Cache-Control': 'no-store'
            }
        })
    })

    app.get('/sessions/:id/files', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const sessionPath = sessionResult.session.metadata?.path
        if (!sessionPath) {
            return c.json({ success: false, error: 'Session path not available' })
        }

        const parsed = fileSearchSchema.safeParse(c.req.query())
        if (!parsed.success) {
            return c.json({ error: 'Invalid query' }, 400)
        }

        const query = parsed.data.query?.trim() ?? ''
        const limit = parsed.data.limit ?? 200
        const args = ['--files']
        if (query) {
            args.push('--iglob', `*${query}*`)
        }

        const result = await runRpc(() => engine.runRipgrep(sessionResult.sessionId, args, sessionPath))
        if (!result.success) {
            return c.json({ success: false, error: result.error ?? 'Failed to list files' })
        }

        const stdout = result.stdout ?? ''
        const files = stdout
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.length > 0)
            .slice(0, limit)
            .map((fullPath) => {
                const parts = fullPath.split('/')
                const fileName = parts[parts.length - 1] || fullPath
                const filePath = parts.slice(0, -1).join('/')
                return {
                    fileName,
                    filePath,
                    fullPath,
                    fileType: 'file' as const
                }
            })

        return c.json({ success: true, files })
    })

    app.get('/sessions/:id/directory', async (c) => {
        const engine = requireSyncEngine(c, getSyncEngine)
        if (engine instanceof Response) {
            return engine
        }

        const sessionResult = requireSessionFromParam(c, engine)
        if (sessionResult instanceof Response) {
            return sessionResult
        }

        const sessionPath = sessionResult.session.metadata?.path
        if (!sessionPath) {
            return c.json({ success: false, error: 'Session path not available' })
        }

        const parsed = directorySchema.safeParse(c.req.query())
        if (!parsed.success) {
            return c.json({ error: 'Invalid query' }, 400)
        }

        const path = parsed.data.path ?? ''
        const result = await runRpc(() => engine.listDirectory(sessionResult.sessionId, path))
        return c.json(result)
    })

    return app
}
