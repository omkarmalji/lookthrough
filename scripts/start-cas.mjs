import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";

const windows = process.platform === "win32";
const localPython = join(process.cwd(), ".venv", windows ? "Scripts/python.exe" : "bin/python");
const python = existsSync(localPython) ? localPython : windows ? "python" : "python3";
const child = spawn(python, ["-m", "uvicorn", "api.index:app", "--host", "127.0.0.1", "--port", "8000", "--no-access-log"], { stdio: "inherit" });
child.on("error", () => { console.error("Install the CAS service dependencies from api/requirements.txt."); process.exitCode = 1; });
child.on("exit", (code) => { process.exitCode = code ?? 0; });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill());
