import { logger } from '@/ui/logger'
import { readFile, stat, writeFile } from 'fs/promises'
import { createHash } from 'crypto'
import { resolve, sep, extname } from 'path'
import { homedir } from 'os'
import type { RpcHandlerManager } from '@/api/rpc/RpcHandlerManager'
import { validatePath } from '../pathSecurity'
import { getGeneratedImage } from '../generatedImages'
import { getErrorMessage, rpcError } from '../rpcResponses'

const IMAGE_EXTENSIONS = new Set([
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.bmp', '.ico'
])

function isImageExtension(path: string): boolean {
    return IMAGE_EXTENSIONS.has(extname(path).toLowerCase())
}

function isInsideHome(absPath: string): boolean {
    const home = resolve(homedir())
    const homeWithSep = home.endsWith(sep) ? home : home + sep
    const normalized = process.platform === 'win32' ? absPath.toLowerCase() : absPath
    const homeCmp = process.platform === 'win32' ? homeWithSep.toLowerCase() : homeWithSep
    const homeBase = process.platform === 'win32' ? home.toLowerCase() : home
    return normalized === homeBase || normalized.startsWith(homeCmp)
}

interface ReadFileRequest {
    path: string
}

interface ReadFileResponse {
    success: boolean
    content?: string
    error?: string
}

interface ReadImageFileRequest {
    path: string
}

interface ReadImageFileResponse {
    success: boolean
    content?: string
    mimeType?: string
    error?: string
}

interface ReadGeneratedImageRequest {
    id: string
}

interface ReadGeneratedImageResponse {
    success: boolean
    content?: string
    mimeType?: string
    fileName?: string
    error?: string
}

interface WriteFileRequest {
    path: string
    content: string
    expectedHash?: string | null
}

interface WriteFileResponse {
    success: boolean
    hash?: string
    error?: string
}

export function registerFileHandlers(rpcHandlerManager: RpcHandlerManager, workingDirectory: string): void {
    rpcHandlerManager.registerHandler<ReadFileRequest, ReadFileResponse>('readFile', async (data) => {
        logger.debug('Read file request:', data.path)

        const validation = validatePath(data.path, workingDirectory)
        if (!validation.valid) {
            return rpcError(validation.error ?? 'Invalid file path')
        }

        try {
            const resolvedPath = resolve(workingDirectory, data.path)
            const buffer = await readFile(resolvedPath)
            const content = buffer.toString('base64')
            return { success: true, content }
        } catch (error) {
            logger.debug('Failed to read file:', error)
            return rpcError(getErrorMessage(error, 'Failed to read file'))
        }
    })

    // Read an image file from anywhere under the user's home directory.
    // Looser than `readFile` (which restricts to the session working dir),
    // because skills often write images to ~/outimage/ or similar locations
    // outside the session cwd. Tighter than arbitrary file read:
    //   - extension must be a known image type
    //   - path must resolve under $HOME
    rpcHandlerManager.registerHandler<ReadImageFileRequest, ReadImageFileResponse>('readImageFile', async (data) => {
        logger.debug('Read image file request:', data.path)

        if (!isImageExtension(data.path)) {
            return rpcError('Not an image file')
        }

        const expandedPath = data.path.startsWith('~')
            ? resolve(homedir(), data.path.slice(data.path.startsWith('~/') ? 2 : 1))
            : resolve(data.path)

        if (!isInsideHome(expandedPath)) {
            return rpcError(`Access denied: Path '${data.path}' is outside the home directory`)
        }

        try {
            const buffer = await readFile(expandedPath)
            const ext = extname(expandedPath).toLowerCase()
            const mimeMap: Record<string, string> = {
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
            return {
                success: true,
                content: buffer.toString('base64'),
                mimeType: mimeMap[ext] ?? 'application/octet-stream'
            }
        } catch (error) {
            logger.debug('Failed to read image file:', error)
            return rpcError(getErrorMessage(error, 'Failed to read image file'))
        }
    })

    rpcHandlerManager.registerHandler<ReadGeneratedImageRequest, ReadGeneratedImageResponse>('readGeneratedImage', async (data) => {
        logger.debug('Read generated image request:', data.id)

        const image = getGeneratedImage(data.id)
        if (!image) {
            return rpcError('Generated image not found')
        }

        try {
            const buffer = await readFile(image.path)
            return {
                success: true,
                content: buffer.toString('base64'),
                mimeType: image.mimeType,
                fileName: image.fileName
            }
        } catch (error) {
            logger.debug('Failed to read generated image:', error)
            return rpcError(getErrorMessage(error, 'Failed to read generated image'))
        }
    })

    rpcHandlerManager.registerHandler<WriteFileRequest, WriteFileResponse>('writeFile', async (data) => {
        logger.debug('Write file request:', data.path)

        const validation = validatePath(data.path, workingDirectory)
        if (!validation.valid) {
            return rpcError(validation.error ?? 'Invalid file path')
        }

        try {
            if (data.expectedHash !== null && data.expectedHash !== undefined) {
                try {
                    const existingBuffer = await readFile(data.path)
                    const existingHash = createHash('sha256').update(existingBuffer).digest('hex')

                    if (existingHash !== data.expectedHash) {
                        return rpcError(`File hash mismatch. Expected: ${data.expectedHash}, Actual: ${existingHash}`)
                    }
                } catch (error) {
                    const nodeError = error as NodeJS.ErrnoException
                    if (nodeError.code !== 'ENOENT') {
                        throw error
                    }
                    return rpcError('File does not exist but hash was provided')
                }
            } else {
                try {
                    await stat(data.path)
                    return rpcError('File already exists but was expected to be new')
                } catch (error) {
                    const nodeError = error as NodeJS.ErrnoException
                    if (nodeError.code !== 'ENOENT') {
                        throw error
                    }
                }
            }

            const buffer = Buffer.from(data.content, 'base64')
            await writeFile(data.path, buffer)

            const hash = createHash('sha256').update(buffer).digest('hex')

            return { success: true, hash }
        } catch (error) {
            logger.debug('Failed to write file:', error)
            return rpcError(getErrorMessage(error, 'Failed to write file'))
        }
    })
}
