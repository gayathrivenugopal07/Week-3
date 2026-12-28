import { MongoMemoryServer } from "mongodb-memory-server-core";
const db = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
process.env.MONGO_URI = db.getUri();
await import("./server.js");
if (process.platform === "win32" && process.env.DAYMARK_OPEN === "1") {
  const {exec} = await import("node:child_process");
  for (let attempt=0; attempt<30; attempt++) {
    try {
      const response = await fetch("http://localhost:3000/");
      if (response.ok) {
        exec('start "" "http://localhost:3000/"');
        break;
      }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 300));
  }
}
