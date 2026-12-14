import { describe, expect, it } from 'vitest';
import { isNavActive } from './navMatch';

describe('isNavActive', () => {
  it('groups /learn, /unit, /review, and /notebook under Home', () => {
    expect(isNavActive('/learn', '/learn')).toBe(true);
    expect(isNavActive('/unit/food', '/learn')).toBe(true);
    expect(isNavActive('/review', '/learn')).toBe(true);
    expect(isNavActive('/notebook', '/learn')).toBe(true);
    expect(isNavActive('/phrasebook', '/learn')).toBe(false);
  });

  it('groups /test and /exam routes under Test', () => {
    expect(isNavActive('/test', '/test')).toBe(true);
    expect(isNavActive('/exam', '/test')).toBe(true);
    expect(isNavActive('/exam/reading/1', '/test')).toBe(true);
    expect(isNavActive('/learn', '/test')).toBe(false);
  });

  it('matches all /classes routes under /classes for non-teachers', () => {
    expect(isNavActive('/classes', '/classes')).toBe(true);
    expect(isNavActive('/classes/123', '/classes')).toBe(true);
    expect(isNavActive('/classes/content', '/classes')).toBe(true);
    expect(isNavActive('/classes/bank', '/classes')).toBe(true);
  });

  it('separates /classes from teacher sub-tabs when isTeacher is true', () => {
    const opts = { isTeacher: true };
    expect(isNavActive('/classes', '/classes', opts)).toBe(true);
    expect(isNavActive('/classes/123', '/classes', opts)).toBe(true);
    expect(isNavActive('/classes/123/students/456', '/classes', opts)).toBe(true);

    expect(isNavActive('/classes/content', '/classes', opts)).toBe(false);
    expect(isNavActive('/classes/content', '/classes/content', opts)).toBe(true);
    expect(isNavActive('/classes/content/new', '/classes/content', opts)).toBe(true);
    expect(isNavActive('/classes/content/new', '/classes', opts)).toBe(false);

    expect(isNavActive('/classes/bank', '/classes', opts)).toBe(false);
    expect(isNavActive('/classes/bank', '/classes/bank', opts)).toBe(true);

    expect(isNavActive('/classes/account', '/classes', opts)).toBe(false);
    expect(isNavActive('/classes/account', '/classes/account', opts)).toBe(true);
  });
});
