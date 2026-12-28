/**
 * Next.js drops Content-Length from streamed answers, and then browsers cannot show how much of a download is left.
 * Routes that know the size put it in X-File-Size, and it gets its proper name just before the headers are sent.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { ServerResponse } = await import("node:http");
  const original = ServerResponse.prototype.writeHead as (this: InstanceType<typeof ServerResponse>, ...args: unknown[]) => InstanceType<typeof ServerResponse>;
  ServerResponse.prototype.writeHead = function (this: InstanceType<typeof ServerResponse>, ...args: unknown[]) {
    const size = this.getHeader("x-file-size");
    if (size !== undefined && !this.headersSent) {
      this.removeHeader("x-file-size");
      this.setHeader("Content-Length", size);
    }
    return original.apply(this, args);
  } as typeof ServerResponse.prototype.writeHead;
}
