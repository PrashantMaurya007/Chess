import { spawn } from "node:child_process";

const backend = spawn("npm", ["run", "dev"], { cwd: "backend", stdio: "inherit", shell: true });
const frontend = spawn("npm", ["run", "dev"], { cwd: "frontend", stdio: "inherit", shell: true });

function shutdown() {
  backend.kill("SIGTERM");
  frontend.kill("SIGTERM");
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
