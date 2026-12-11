// Helper for e2e drift tests: serves the current contents of a body file.
// Runs as a separate process (not inside the test runner) because this
// environment blocks a node-spawned child from reaching its ancestor's
// loopback listener; child-to-child loopback works fine.
// Usage: node link-server.mjs <port-file> <body-file>
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";

const [portFile, bodyFile] = process.argv.slice(2);
const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/plain" });
  res.end(readFileSync(bodyFile, "utf8"));
});
server.listen(0, "127.0.0.1", () => {
  writeFileSync(portFile, String(server.address().port));
});
