/**
 * unhandledRejection: log and keep running (one failed promise must not drop every live room).
 * uncaughtException: log, then exit 1, since state may be corrupt; the platform restarts us.
 */
export function installProcessGuards(): void {
  process.on('unhandledRejection', (reason) => console.error('unhandledRejection', reason));
  process.on('uncaughtException', (err) => {
    console.error('uncaughtException', err);
    setTimeout(() => process.exit(1), 100).unref();
  });
}
