import { useEffect, useState, useCallback } from 'react'
import { useHappyChatContext } from '@/components/AssistantChat/context'

export const COMPOSER_APPEND_EVENT = 'hapi:composer-append'

export type ComposerAppendDetail = {
    text: string
}

const FILE_NAME_FROM_PATH = (path: string): string => {
    const last = path.split('/').pop() ?? path
    return last || path
}

export function SessionImagePreview(props: { path: string }) {
    const { path } = props
    const ctx = useHappyChatContext()
    const [objectUrl, setObjectUrl] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [isFullscreen, setIsFullscreen] = useState(false)

    useEffect(() => {
        let disposed = false
        let nextObjectUrl: string | null = null

        setObjectUrl(null)
        setError(null)
        void ctx.api.getSessionFileBlob(ctx.sessionId, path)
            .then((blob) => {
                if (disposed) return
                nextObjectUrl = URL.createObjectURL(blob)
                setObjectUrl(nextObjectUrl)
            })
            .catch((err: unknown) => {
                if (disposed) return
                setError(err instanceof Error ? err.message : 'Failed to load image')
            })

        return () => {
            disposed = true
            if (nextObjectUrl) {
                URL.revokeObjectURL(nextObjectUrl)
            }
        }
    }, [ctx.api, ctx.sessionId, path])

    const handleDownload = useCallback(() => {
        if (!objectUrl) return
        const a = document.createElement('a')
        a.href = objectUrl
        a.download = FILE_NAME_FROM_PATH(path)
        document.body.appendChild(a)
        a.click()
        a.remove()
    }, [objectUrl, path])

    const handleUseAsReference = useCallback(() => {
        const detail: ComposerAppendDetail = { text: `@${path}` }
        window.dispatchEvent(new CustomEvent(COMPOSER_APPEND_EVENT, { detail }))
    }, [path])

    if (error) {
        return (
            <code
                className="aui-md-code break-words rounded-md border border-[var(--app-inline-code-border)] bg-[var(--app-inline-code-bg)] px-[0.38em] py-[0.14em] font-mono text-[0.88em] text-[var(--app-inline-code-fg)]"
                title={`图片未预览：${error}`}
            >
                {path}
            </code>
        )
    }

    return (
        <>
            <div className="my-2 inline-block max-w-full overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-tool-card-bg)]">
                <div className="px-3 py-1.5 text-xs text-[var(--app-hint)] truncate" title={path}>
                    {FILE_NAME_FROM_PATH(path)}
                </div>
                <div className="relative">
                    {objectUrl ? (
                        <button
                            type="button"
                            onClick={() => setIsFullscreen(true)}
                            className="block w-full"
                            title="点击放大"
                        >
                            <img
                                src={objectUrl}
                                alt={FILE_NAME_FROM_PATH(path)}
                                className="max-h-[24rem] max-w-full object-contain bg-[var(--app-subtle-bg)]"
                                draggable={false}
                            />
                        </button>
                    ) : (
                        <div className="h-40 w-72 max-w-full animate-pulse bg-[var(--app-subtle-bg)]" />
                    )}
                </div>
                <div className="flex items-center gap-2 px-2 py-1.5 border-t border-[var(--app-border)]">
                    <button
                        type="button"
                        onClick={handleDownload}
                        disabled={!objectUrl}
                        className="px-2 py-1 text-xs rounded hover:bg-[var(--app-subtle-bg)] text-[var(--app-fg)] disabled:opacity-40"
                    >
                        下载
                    </button>
                    <button
                        type="button"
                        onClick={handleUseAsReference}
                        className="px-2 py-1 text-xs rounded hover:bg-[var(--app-subtle-bg)] text-[var(--app-fg)]"
                    >
                        用作输入
                    </button>
                </div>
            </div>

            {isFullscreen && objectUrl && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
                    onClick={() => setIsFullscreen(false)}
                >
                    <img
                        src={objectUrl}
                        alt={FILE_NAME_FROM_PATH(path)}
                        className="max-h-full max-w-full object-contain"
                    />
                </div>
            )}
        </>
    )
}
