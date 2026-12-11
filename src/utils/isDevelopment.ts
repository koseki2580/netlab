/**
 * Whether the app runs in development. A library cannot read `import.meta.env.DEV`
 * (the library build bakes it in as `false`), so this reads the app's
 * `process.env.NODE_ENV`, which every common bundler replaces in the app's build.
 * Where nothing defines `process` (a page loading the files untouched), it is
 * not development: nothing is printed.
 */
export function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== 'production';
  } catch {
    return false;
  }
}
