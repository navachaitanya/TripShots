// The standalone server does not include static files, so copy them next to it.
import { cpSync, existsSync, rmSync } from "node:fs";
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
if (existsSync("public")) cpSync("public", ".next/standalone/public", { recursive: true });
// The image optimizer is not used, and its library only runs on the system it was installed on.
for (const name of ["sharp", "@img"]) rmSync(`.next/standalone/node_modules/${name}`, { recursive: true, force: true });
console.log("Standalone build is ready in .next/standalone");
