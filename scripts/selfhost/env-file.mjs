import { randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, resolve } from "node:path";

export class EnvFileError extends Error {
  constructor(message, code = "ENV_FILE_ERROR") {
    super(message);
    this.name = "EnvFileError";
    this.code = code;
  }
}

function decodeQuotedDouble(raw) {
  let output = "";
  let index = 1;
  while (index < raw.length) {
    const character = raw[index];
    if (character === undefined) {
      break;
    }
    if (character === "\\") {
      const next = raw[index + 1];
      index += 2;
      if (next === "n") {
        output += "\n";
      } else if (next === "r") {
        output += "\r";
      } else if (next === "t") {
        output += "\t";
      } else if (next === "\\" || next === '"') {
        output += next;
      } else if (next === undefined) {
        output += "\\";
      } else {
        output += `\\${next}`;
      }
      continue;
    }
    if (character === '"') {
      break;
    }
    output += character;
    index += 1;
  }
  return output;
}

function decodeEnvValue(rawValue) {
  const raw = rawValue.trim();
  if (raw.startsWith('"')) {
    return decodeQuotedDouble(raw);
  }
  if (raw.startsWith("'")) {
    const end = raw.indexOf("'", 1);
    return end === -1 ? raw.slice(1) : raw.slice(1, end);
  }
  return raw.replace(/\s+#.*$/, "").trim();
}

/** Parses KEY=value lines (comments, `export`, and quoted values supported). */
export function parseEnvFile(content) {
  const result = {};
  for (const rawLine of String(content).split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    if (line.startsWith("export ")) {
      line = line.slice(7).trimStart();
    }
    const equals = line.indexOf("=");
    if (equals <= 0) {
      continue;
    }
    const key = line.slice(0, equals).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }
    result[key] = decodeEnvValue(line.slice(equals + 1));
  }
  return result;
}

/** Formats a value for a Compose-compatible env file. */
export function formatEnvValue(value) {
  const text = value === undefined || value === null ? "" : String(value);
  if (text === "") {
    return "";
  }
  if (/^[A-Za-z0-9_./:@%+,=-]+$/.test(text)) {
    return text;
  }
  if (text.includes("$") && !text.includes("'") && !/[\r\n]/.test(text)) {
    return `'${text}'`;
  }
  const escaped = text
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\r")
    .replaceAll("\t", "\\t");
  return `"${escaped}"`;
}

export function readEnvFile(filePath) {
  const absolute = resolve(filePath);
  if (!existsSync(absolute)) {
    throw new EnvFileError(`Env file not found at ${absolute}.`, "ENOENT");
  }
  return parseEnvFile(readFileSync(absolute, "utf8"));
}

/**
 * Writes a file through an exclusive temp file + rename in the same directory.
 * Refuses to replace an existing file unless `overwrite` is true.
 */
export function writeEnvFileAtomic(
  filePath,
  content,
  { overwrite = true, mode = 0o600, verifyRead } = {},
) {
  const absolute = resolve(filePath);
  if (!overwrite && existsSync(absolute)) {
    throw new EnvFileError(
      `Env file already exists at ${absolute}. Re-run with --force to replace it.`,
      "EEXIST",
    );
  }
  const directory = dirname(absolute);
  mkdirSync(directory, { recursive: true });
  const tempPath = resolve(
    directory,
    `.${basename(absolute)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`,
  );
  try {
    writeFileSync(tempPath, content, { encoding: "utf8", mode, flag: "wx" });
    try {
      chmodSync(tempPath, mode);
    } catch {
      // Windows does not implement POSIX modes; best effort only.
    }
    if (typeof verifyRead === "function") {
      verifyRead(readFileSync(tempPath, "utf8"));
    }
    if (!overwrite && existsSync(absolute)) {
      throw new EnvFileError(
        `Env file already exists at ${absolute}. Re-run with --force to replace it.`,
        "EEXIST",
      );
    }
    try {
      renameSync(tempPath, absolute);
    } catch (error) {
      if (overwrite && existsSync(absolute)) {
        unlinkSync(absolute);
        renameSync(tempPath, absolute);
      } else {
        throw error;
      }
    }
    try {
      chmodSync(absolute, mode);
    } catch {
      // Best effort on Windows.
    }
  } finally {
    rmSync(tempPath, { force: true });
  }
  return absolute;
}

/** Patches keys in place while preserving unrelated lines, comments, and key order. */
export function updateEnvFileContent(content, updates) {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  let lines = content.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  for (const [key, value] of Object.entries(updates)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new EnvFileError(`Invalid env key: ${key}`, "EINVAL");
    }
    const pattern = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`);
    const replacement = `${key}=${formatEnvValue(value)}`;
    const nextLines = [];
    let replaced = false;
    for (const line of lines) {
      if (pattern.test(line)) {
        if (!replaced) {
          nextLines.push(replacement);
          replaced = true;
        }
        continue;
      }
      nextLines.push(line);
    }
    if (!replaced) {
      nextLines.push(replacement);
    }
    lines = nextLines;
  }
  return `${lines.join(eol)}${eol}`;
}

export function patchEnvFile(filePath, updates) {
  const absolute = resolve(filePath);
  if (!existsSync(absolute)) {
    throw new EnvFileError(`Env file not found at ${absolute}.`, "ENOENT");
  }
  const current = readFileSync(absolute, "utf8");
  const next = updateEnvFileContent(current, updates);
  return writeEnvFileAtomic(absolute, next, { overwrite: true, mode: 0o600 });
}
