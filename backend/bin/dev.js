"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

function findPhpBinary() {
  const probe = spawnSync("php", ["-v"], { stdio: "ignore" });
  if (!probe.error && probe.status === 0) {
    return "php";
  }
  if (process.platform === "win32") {
    const candidates = ["C:\\xampp\\php\\php.exe", "C:\\php\\php.exe"];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

const phpBin = findPhpBinary();
if (!phpBin) {
  console.error(
    "PHP is not installed or not on PATH. Install PHP 8.2+ or add your PHP folder (e.g. C:\\xampp\\php) to PATH."
  );
  process.exit(1);
}

const backendRoot = path.resolve(__dirname, "..");
console.log(`Starting PHP backend server on http://127.0.0.1:8000 using ${phpBin}`);
const child = spawn(phpBin, ["-S", "127.0.0.1:8000", "-t", "public", "public/index.php"], {
  cwd: backendRoot,
  stdio: "inherit"
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
