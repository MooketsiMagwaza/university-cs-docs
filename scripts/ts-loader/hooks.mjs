// Lets Node import this repo's TypeScript modules from audit scripts: bare relative specifiers such as './parser'
// resolve to './parser.ts', the same way the Next.js bundler resolves them.
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && /^\.{1,2}\//.test(specifier) && !/\.[a-z]+$/.test(specifier)) {
      for (const suffix of ['.ts', '/index.ts']) {
        try {
          return await nextResolve(specifier + suffix, context);
        } catch {
          // try the next candidate
        }
      }
    }
    throw error;
  }
}
