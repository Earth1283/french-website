const HOME_PATHS = ['/learn', '/unit', '/review', '/notebook'];
// DELF prep lives under the Test tab: placement and exam practice together.
const TEST_PATHS = ['/test', '/exam'];
const TEACHER_SUB_PATHS = ['/classes/content', '/classes/bank', '/classes/account'];

export function isNavActive(
  pathname: string,
  to: string,
  options?: { isTeacher?: boolean },
): boolean {
  const matches = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  if (to === '/learn') return HOME_PATHS.some(matches);
  if (to === '/test') return TEST_PATHS.some(matches);
  if (options?.isTeacher && to === '/classes') {
    return matches('/classes') && !TEACHER_SUB_PATHS.some(matches);
  }
  return matches(to);
}
