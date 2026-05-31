const IMAGE_PATH_HREF_PREFIX = 'hapi-image-path:'

const IMAGE_EXTENSIONS = new Set([
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico'
])

// Matches an absolute or home-relative path ending in an image extension.
// Examples:
//   /Users/bff/output/img.png
//   /Users/bff/output/product photo 01.png
//   ~/Pictures/lifestyle-01.jpg
//   ./relative/file.webp
//   ../up/one.gif
//   C:\Users\bff\img.png  (Windows)
//   C:/Users/bff/img.png
const IMAGE_PATH_PATTERN = /(?:(?:[A-Za-z]:[\\/])|~?\/|\.{1,2}\/)[^`"'<>\r\n]+?\.(?:png|jpg|jpeg|gif|webp|svg|avif|bmp|ico)/gi

const TRAILING_PUNCTUATION = new Set(['.', ',', ';', ':', '!', '?', ')', ']', '}'])

type MarkdownNode = {
    type?: string
    value?: string
    url?: string
    alt?: string
    title?: string | null
    children?: MarkdownNode[]
}

export function createImagePathHref(path: string): string {
    return `${IMAGE_PATH_HREF_PREFIX}${encodeURIComponent(path)}`
}

export function decodeImagePathHref(href: string | null | undefined): string | null {
    if (!href || !href.startsWith(IMAGE_PATH_HREF_PREFIX)) return null
    try {
        return decodeURIComponent(href.slice(IMAGE_PATH_HREF_PREFIX.length))
    } catch {
        return null
    }
}

function trimTrailingPunctuation(value: string): string {
    let path = value
    while (path.length > 0 && TRAILING_PUNCTUATION.has(path[path.length - 1])) {
        path = path.slice(0, -1)
    }
    return path
}

function hasImageExtension(value: string): boolean {
    const dot = value.lastIndexOf('.')
    if (dot < 0) return false
    return IMAGE_EXTENSIONS.has(value.slice(dot + 1).toLowerCase())
}

function decodePathUrl(value: string): string {
    if (!value.includes('%')) return value
    try {
        return decodeURIComponent(value)
    } catch {
        return value
    }
}

function looksLikeImagePath(value: string): boolean {
    const path = trimTrailingPunctuation(decodePathUrl(value.trim()))
    if (!hasImageExtension(path)) return false
    return /^(?:[A-Za-z]:[\\/]|~?\/|\.{1,2}\/)/.test(path)
}

function transformTextNode(node: MarkdownNode): MarkdownNode[] {
    const value = node.value ?? ''
    if (!value) return [node]

    const parts: MarkdownNode[] = []
    let lastIndex = 0

    IMAGE_PATH_PATTERN.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = IMAGE_PATH_PATTERN.exec(value)) !== null) {
        const rawMatch = match[0]
        const path = trimTrailingPunctuation(rawMatch)
        if (!hasImageExtension(path)) continue

        if (match.index > lastIndex) {
            parts.push({ type: 'text', value: value.slice(lastIndex, match.index) })
        }
        parts.push({
            type: 'image',
            url: createImagePathHref(path),
            alt: path,
            title: null
        })
        const trailing = rawMatch.length - path.length
        if (trailing > 0) {
            parts.push({ type: 'text', value: rawMatch.slice(path.length) })
        }
        lastIndex = match.index + rawMatch.length
    }

    if (parts.length === 0) return [node]
    if (lastIndex < value.length) {
        parts.push({ type: 'text', value: value.slice(lastIndex) })
    }
    return parts
}

const INLINE_CODE_PATH_REGEX = /^[\s]*((?:[A-Za-z]:[\\/]|~?\/|\.{1,2}\/)[^`"'<>\r\n]+?\.(?:png|jpg|jpeg|gif|webp|svg|avif|bmp|ico))[\s]*$/i

function inlineCodeAsImage(node: MarkdownNode): MarkdownNode | null {
    if (node.type !== 'inlineCode') return null
    const value = node.value ?? ''
    const match = value.match(INLINE_CODE_PATH_REGEX)
    if (!match) return null
    const path = match[1]
    return {
        type: 'image',
        url: createImagePathHref(path),
        alt: path,
        title: null
    }
}

function normalizeImageNode(node: MarkdownNode): void {
    if (node.type !== 'image' || typeof node.url !== 'string') return
    if (decodeImagePathHref(node.url)) return
    if (!looksLikeImagePath(node.url)) return

    const path = trimTrailingPunctuation(decodePathUrl(node.url.trim()))
    node.url = createImagePathHref(path)
    node.alt = node.alt || path
    node.title = node.title ?? null
}

function visit(node: MarkdownNode, parentType: string | null = null): void {
    if (!node.children) return
    // Don't rewrite inside links or image alt/title contexts
    if (parentType === 'link' || parentType === 'linkReference' || parentType === 'image') return
    if (parentType === 'code') return  // fenced/indented code blocks: never rewrite

    const nextChildren: MarkdownNode[] = []
    for (const child of node.children) {
        if (child.type === 'text') {
            nextChildren.push(...transformTextNode(child))
            continue
        }
        if (child.type === 'inlineCode') {
            const asImage = inlineCodeAsImage(child)
            nextChildren.push(asImage ?? child)
            continue
        }
        if (child.type === 'image') {
            normalizeImageNode(child)
            nextChildren.push(child)
            continue
        }
        visit(child, child.type ?? null)
        nextChildren.push(child)
    }
    node.children = nextChildren
}

export function remarkImagePaths() {
    return (tree: MarkdownNode) => visit(tree)
}
