import { describe, expect, it } from 'vitest';
import { emptyAnnotations, formatAnnotationsMarkdown, getDocAnnotationKey } from './pdfAnnotations';

describe('pdfAnnotations', () => {
  it('builds distinct keys for local and remote documents', () => {
    const localKey = getDocAnnotationKey({
      id: 'abc123',
      title: 'Paris',
      format: 'pdf',
      file: new File(['%PDF-1.4'], 'paris.pdf', { type: 'application/pdf' }),
      position: 1,
      opened: 1,
    });
    const remoteKey = getDocAnnotationKey({
      title: 'Edito',
      format: 'pdf',
      position: 1,
      size: 10,
      path: '/api/student/textbooks/book-1/file',
    });
    expect(localKey).toBe('local:abc123');
    expect(remoteKey).toBe('remote:/api/student/textbooks/book-1/file');
  });

  it('formats bookmarks, quoted highlights, area highlights, and notes by page', () => {
    const data = emptyAnnotations('local:demo');
    data.bookmarks = [3, 1];
    data.items = [
      {
        id: 'h1',
        kind: 'highlight',
        page: 1,
        color: 'amber',
        rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.04 }],
        quote: 'Il faisait très beau ce matin-là.',
        note: 'Imparfait for scene setting',
        createdAt: 10,
      },
      {
        id: 'n1',
        kind: 'note',
        page: 2,
        color: 'sage',
        x: 0.5,
        y: 0.4,
        note: 'Check conjugations of partir',
        createdAt: 20,
      },
      {
        id: 'i1',
        kind: 'ink',
        page: 2,
        color: 'ink',
        width: 0.003,
        points: [[0.1, 0.1], [0.2, 0.2]],
        createdAt: 25,
      },
    ];
    const md = formatAnnotationsMarkdown('Rencontres à Lyon', data);
    expect(md).toContain('# Rencontres à Lyon - Study Notes');
    expect(md).toContain('**Bookmarked pages:** p. 1, p. 3');
    expect(md).toContain('## Page 1 (Bookmarked)');
    expect(md).toContain('> « Il faisait très beau ce matin-là. »');
    expect(md).toContain('Note: Imparfait for scene setting');
    expect(md).toContain('## Page 2');
    expect(md).toContain('**Note (Sage):** Check conjugations of partir');
    expect(md).toContain('## Page 3 (Bookmarked)');
    expect(md).not.toContain('ink');
  });

  it('handles empty annotations gracefully', () => {
    const md = formatAnnotationsMarkdown('Empty doc', emptyAnnotations('local:empty'));
    expect(md).toContain('_No highlights, notes, or bookmarks yet._');
  });
});
