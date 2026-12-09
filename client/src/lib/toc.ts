export interface TocHeading {
  id: string
  text: string
  level: 2 | 3
}

export function slugifyHeading(value: string, fallbackIndex = 0): string {
  const base = value
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)

  return base || `section-${fallbackIndex + 1}`
}

export function collectHeadings(root: HTMLElement): TocHeading[] {
  return Array.from(root.querySelectorAll<HTMLElement>('h2[id], h3[id]'))
    .map((element) => {
      const level = element.tagName === 'H2' ? 2 : 3
      return {
        id: element.id,
        text: (element.textContent ?? '').trim(),
        level: level as 2 | 3,
      }
    })
    .filter((heading) => heading.id.length > 0 && heading.text.length > 0)
}
