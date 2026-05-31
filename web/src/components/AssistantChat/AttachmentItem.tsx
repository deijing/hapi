import { useState, useEffect } from 'react'
import { AttachmentPrimitive, useThreadComposerAttachment } from '@assistant-ui/react'
import { Spinner } from '@/components/Spinner'

function ErrorIcon() {
    return (
        <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
            <path d="M8 5v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="8" cy="11" r="0.75" fill="currentColor" />
        </svg>
    )
}

function RemoveIcon() {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <line x1="3" y1="3" x2="9" y2="9" />
            <line x1="9" y1="3" x2="3" y2="9" />
        </svg>
    )
}

export function AttachmentItem() {
    const attachment = useThreadComposerAttachment() as any
    const { name, status, contentType, file, url } = attachment
    const isUploading = status.type === 'running'
    const isError = status.type === 'incomplete'
    const isImage = contentType?.startsWith('image/') || name.match(/\.(jpg|jpeg|png|gif|webp)$/i)

    const [objectUrl, setObjectUrl] = useState<string | null>(null)
    const [isFullscreen, setIsFullscreen] = useState(false)

    useEffect(() => {
        if (!isImage) return

        let urlToUse = url
        let needsRevoke = false

        if (file instanceof File || file instanceof Blob) {
            urlToUse = URL.createObjectURL(file)
            needsRevoke = true
        }

        if (urlToUse) {
            setObjectUrl(urlToUse)
        }

        return () => {
            if (needsRevoke && urlToUse) {
                URL.revokeObjectURL(urlToUse)
            }
        }
    }, [file, url, isImage])

    return (
        <>
            <AttachmentPrimitive.Root className="group relative flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pr-2 pl-1 py-1 text-sm shadow-sm transition-all hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700">
                {isImage && objectUrl ? (
                    <button 
                        type="button" 
                        onClick={() => setIsFullscreen(true)}
                        className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 hover:opacity-90 transition-opacity"
                        title="点击预览"
                    >
                        <img src={objectUrl} alt={name} className="h-full w-full object-cover" />
                    </button>
                ) : (
                    <div className="pl-2" />
                )}

                <div className="flex flex-col min-w-0 mr-1 max-w-[120px]">
                    <div className="flex items-center gap-1.5">
                        {isUploading ? <Spinner size="sm" label={null} className="text-blue-500 shrink-0" /> : null}
                        {isError ? (
                            <span className="text-red-500 shrink-0">
                                <ErrorIcon />
                            </span>
                        ) : null}
                        <span className={`truncate text-slate-700 dark:text-slate-300 font-medium ${isError ? 'text-red-500 line-through' : ''}`}>{name}</span>
                    </div>
                    {isError ? <span className="text-[10px] text-red-500 whitespace-nowrap">Upload failed</span> : null}
                </div>

                <AttachmentPrimitive.Remove
                    className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                    aria-label="Remove attachment"
                    title="移除附件"
                >
                    <RemoveIcon />
                </AttachmentPrimitive.Remove>
            </AttachmentPrimitive.Root>

            {isFullscreen && objectUrl && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm cursor-zoom-out"
                    onClick={() => setIsFullscreen(false)}
                >
                    <img
                        src={objectUrl}
                        alt={name}
                        className="max-h-full max-w-full object-contain rounded-lg shadow-2xl"
                    />
                </div>
            )}
        </>
    )
}
