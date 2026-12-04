/**
 * Release builds: silence console.log, info, debug and warn.
 *
 * Many of the app's log lines print whole error or data objects, which can
 * include names, phone numbers or addresses, and on Android anyone with the
 * phone and a USB cable can read them. Development builds keep every log.
 * console.error stays on so real crashes can still be diagnosed.
 *
 * Imported first in src/app/_layout.tsx so it runs before anything logs.
 */
if (!__DEV__) {
  const quiet = () => {};
  console.log = quiet;
  console.info = quiet;
  console.debug = quiet;
  console.warn = quiet;
}

export {};
