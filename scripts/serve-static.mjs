import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, resolve, sep, join } from "node:path";
if (existsSync(".env")) process.loadEnvFile(".env");
const root = resolve("out");
if (!existsSync(join(root,"index.html"))) throw new Error("Run npm run build first.");
const prefix = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const port = Number(process.env.PORT ?? 3000);
const types = {".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".wasm":"application/wasm",".json":"application/json",".webmanifest":"application/manifest+json",".jpg":"image/jpeg",".jpeg":"image/jpeg",".xml":"application/xml; charset=utf-8",".rsc":"text/x-component",".wav":"audio/wav",".woff2":"font/woff2",".woff":"font/woff",".svg":"image/svg+xml",".png":"image/png",".ico":"image/x-icon",".txt":"text/plain; charset=utf-8"};
createServer((req,res)=>{
  try {
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("X-Frame-Options","DENY");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Permissions-Policy","camera=(), microphone=(), geolocation=()");
    if (req.method!=="GET" && req.method!=="HEAD") {res.writeHead(405,{Allow:"GET, HEAD"});return res.end();}
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (path === prefix && prefix) { res.writeHead(302,{Location:`${prefix}/`}); return res.end(); }
    if (prefix && !path.startsWith(prefix+"/")) {res.writeHead(404);return res.end("Outside configured site path");}
    let file = resolve(root, `.${path.slice(prefix.length)}`);
    if (file!==root && !file.startsWith(root+sep)) {res.writeHead(403);return res.end();}
    if (existsSync(file) && statSync(file).isDirectory()) file=join(file,"index.html");
    if (!existsSync(file) || !statSync(file).isFile()) {res.writeHead(404,{"Content-Type":"text/plain"});return res.end("Not found");}
    res.setHeader("Cache-Control",path.includes("/_next/static/")?"public, max-age=31536000, immutable":"no-cache");
    res.writeHead(200,{"Content-Type":types[extname(file)]??"application/octet-stream","Content-Length":statSync(file).size});
    if(req.method==="HEAD")return res.end();
    createReadStream(file).pipe(res);
  } catch {res.writeHead(400);res.end("Bad request");}
}).listen(port,"127.0.0.1",()=>console.log(`Static preview: http://localhost:${port}${prefix}/`));
