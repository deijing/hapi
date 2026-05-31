import { describe, expect, it } from 'vitest'
import { decodeImagePathHref, remarkImagePaths } from '@/lib/remark-image-paths'

type TestNode = {
    type: string
    value?: string
    url?: string
    alt?: string
    title?: string | null
    children?: TestNode[]
}

function transformChildren(children: TestNode[]): TestNode[] {
    const tree: TestNode = {
        type: 'root',
        children: [{ type: 'paragraph', children }]
    }
    remarkImagePaths()(tree)
    return tree.children?.[0]?.children ?? []
}

function transformText(text: string): TestNode[] {
    return transformChildren([{ type: 'text', value: text }])
}

function imagePath(node: TestNode): string | null {
    return typeof node.url === 'string' ? decodeImagePathHref(node.url) : null
}

describe('remarkImagePaths', () => {
    it('renders inline-code absolute image paths with spaces as images', () => {
        const path = '/Users/bff/Desktop/电商hapi/image/Vintage Embossed Glass Tumbler/20260529_1733_Vintage Embossed Glass Tumbler_main_01.png'
        const nodes = transformChildren([{ type: 'inlineCode', value: path }])

        expect(nodes).toHaveLength(1)
        expect(nodes[0].type).toBe('image')
        expect(imagePath(nodes[0])).toBe(path)
    })

    it('renders plain text absolute image paths with spaces as images', () => {
        const path = '/Users/bff/Desktop/电商hapi/image/Vintage Embossed Glass Tumbler/main image 01.png'
        const nodes = transformText(`主图：${path}`)

        const image = nodes.find((node) => node.type === 'image')
        expect(imagePath(image!)).toBe(path)
    })

    it('normalizes existing markdown image nodes with local paths', () => {
        const path = '/Users/bff/Desktop/电商hapi/image/Vintage Embossed Glass Tumbler/main image 01.png'
        const nodes = transformChildren([{ type: 'image', url: encodeURI(path), alt: '主图', title: null }])

        expect(nodes[0].type).toBe('image')
        expect(imagePath(nodes[0])).toBe(path)
        expect(nodes[0].alt).toBe('主图')
    })
})
