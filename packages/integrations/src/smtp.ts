import { createHash } from "node:crypto";
import net from "node:net";
import { hostname as osHostname } from "node:os";
import tls from "node:tls";
import type { PostmarkClient, PostmarkSendEmailRequest, PostmarkSendEmailResult } from "./types.js";

/**
 * Dependency-free SMTP client (Node builtins only) used by the generic mail
 * driver. Supports plain SMTP, implicit TLS (SMTP_SECURE=true), opportunistic
 * STARTTLS, and optional AUTH PLAIN/LOGIN. Error messages never include
 * credentials, recipients, subjects, or message bodies.
 */
export interface SmtpConfig {
  host: string;
  port: number;
  secure?: boolean;
  user?: string | null;
  pass?: string | null;
  from: string;
  timeoutMs?: number;
  hostname?: string;
  rejectUnauthorized?: boolean;
}

export interface SmtpMailMessage {
  to: string | string[];
  from?: string;
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  date?: Date;
}

export interface SmtpSendResult {
  messageId: string;
  accepted: string[];
  responseCode: number;
  submittedAt: string;
}

export class SmtpError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly responseCode: number | null;

  constructor(
    code: string,
    message: string,
    options: { retryable?: boolean; responseCode?: number | null } = {},
  ) {
    super(message);
    this.name = "SmtpError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.responseCode = options.responseCode ?? null;
  }
}

interface SmtpReply {
  code: number;
  lines: string[];
}

interface SmtpCapabilities {
  startTls: boolean;
  authMechanisms: string[];
}

const DEFAULT_TIMEOUT_MS = 15_000;

function isLoopbackHost(host: string): boolean {
  const normalized = host
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1"
  );
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function sanitizeHeaderValue(value: string, field: string): string {
  if (/[\r\n]/.test(value)) {
    throw new SmtpError("smtp_invalid_message", `Email ${field} contains a line break.`);
  }
  return value;
}

interface Mailbox {
  display: string | null;
  address: string;
}

function parseMailbox(input: string): Mailbox {
  const value = sanitizeHeaderValue(input.trim(), "address");
  const match = /^(.*)<([^<>]+)>\s*$/.exec(value);
  let display: string | null = null;
  let address = value;
  if (match) {
    const rawDisplay = (match[1] ?? "").trim();
    display = rawDisplay.replace(/^"(.*)"$/, "$1").replace(/\\(.)/g, "$1") || null;
    address = (match[2] ?? "").trim();
  }
  if (display !== null) {
    sanitizeHeaderValue(display, "display name");
  }
  if (
    address.length === 0 ||
    address.length > 512 ||
    !/^[^@\s<>(),;:\\"]+@[^@\s<>(),;:\\"]+$/.test(address)
  ) {
    throw new SmtpError("smtp_invalid_message", "Email address is invalid.");
  }
  return { display, address };
}

function encodeHeaderText(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) {
    return value;
  }
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function formatDisplayName(display: string): string {
  if (!/^[\x20-\x7e]*$/.test(display)) {
    return encodeHeaderText(display);
  }
  if (/[\s()<>@,;:\\".[\]]/.test(display)) {
    return `"${display.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return display;
}

function formatMailbox(mailbox: Mailbox): string {
  return mailbox.display
    ? `${formatDisplayName(mailbox.display)} <${mailbox.address}>`
    : mailbox.address;
}

function normalizeCrlf(value: string): string {
  return value.replace(/\r\n?/g, "\n").replace(/\n/g, "\r\n");
}

function dotStuff(value: string): string {
  return value
    .split("\r\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
}

function renderMessage(input: {
  from: Mailbox;
  recipients: Mailbox[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: Mailbox;
  headers?: Record<string, string>;
  date: Date;
  messageId: string;
}): string {
  const subject = sanitizeHeaderValue(input.subject, "subject");
  const headers: string[] = [
    `From: ${formatMailbox(input.from)}`,
    `To: ${input.recipients.map((recipient) => recipient.address).join(", ")}`,
    `Subject: ${encodeHeaderText(subject)}`,
    `Date: ${input.date.toUTCString()}`,
    `Message-ID: ${input.messageId}`,
    "MIME-Version: 1.0",
  ];
  if (input.replyTo) {
    headers.push(`Reply-To: ${formatMailbox(input.replyTo)}`);
  }
  for (const [name, rawValue] of Object.entries(input.headers ?? {})) {
    if (!/^[A-Za-z0-9-]+$/.test(name)) {
      throw new SmtpError("smtp_invalid_message", "Email header name is invalid.");
    }
    const lower = name.toLowerCase();
    if (
      ["from", "to", "subject", "date", "message-id", "mime-version", "content-type"].includes(
        lower,
      )
    ) {
      continue;
    }
    headers.push(`${name}: ${sanitizeHeaderValue(rawValue, "header")}`);
  }
  let body: string;
  if (input.html !== undefined && input.text.trim().length > 0) {
    const boundary = `vif-${sha256Hex(`${input.messageId}|boundary`).slice(0, 20)}`;
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    body = [
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      normalizeCrlf(input.text),
      `--${boundary}`,
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      normalizeCrlf(input.html),
      `--${boundary}--`,
    ].join("\r\n");
  } else if (input.html !== undefined) {
    headers.push("Content-Type: text/html; charset=utf-8");
    headers.push("Content-Transfer-Encoding: 8bit");
    body = normalizeCrlf(input.html);
  } else {
    headers.push("Content-Type: text/plain; charset=utf-8");
    headers.push("Content-Transfer-Encoding: 8bit");
    body = normalizeCrlf(input.text);
  }
  return `${headers.join("\r\n")}\r\n\r\n${body}`;
}

class SmtpSession {
  private socket: net.Socket | tls.TLSSocket | null = null;
  private buffer = "";
  private replyLines: string[] = [];
  private replies: SmtpReply[] = [];
  private pending: { resolve: (reply: SmtpReply) => void; reject: (error: Error) => void } | null =
    null;
  private failure: Error | null = null;
  private closed = false;

  constructor(private readonly timeoutMs: number) {}

  private readonly handleData = (chunk: string | Buffer): void => {
    this.buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    this.drainBuffer();
  };

  private readonly handleError = (): void => {
    this.fail(new SmtpError("smtp_unreachable", "SMTP connection failed.", { retryable: true }));
  };

  private readonly handleClose = (): void => {
    this.fail(
      new SmtpError("smtp_connection_closed", "SMTP connection closed unexpectedly.", {
        retryable: true,
      }),
    );
  };

  private readonly handleTimeout = (): void => {
    this.fail(new SmtpError("smtp_timeout", "SMTP operation timed out.", { retryable: true }));
    this.socket?.destroy();
  };

  attach(socket: net.Socket | tls.TLSSocket): void {
    this.socket = socket;
    this.closed = false;
    this.buffer = "";
    this.replyLines = [];
    this.replies = [];
    this.pending = null;
    this.failure = null;
    socket.setTimeout(this.timeoutMs);
    socket.on("data", this.handleData);
    socket.on("error", this.handleError);
    socket.on("close", this.handleClose);
    socket.on("timeout", this.handleTimeout);
  }

  detach(): net.Socket | tls.TLSSocket | null {
    const socket = this.socket;
    if (!socket) {
      return null;
    }
    socket.removeListener("data", this.handleData);
    socket.removeListener("error", this.handleError);
    socket.removeListener("close", this.handleClose);
    socket.removeListener("timeout", this.handleTimeout);
    socket.setTimeout(0);
    this.socket = null;
    return socket;
  }

  private drainBuffer(): void {
    for (;;) {
      const match = /\r?\n/.exec(this.buffer);
      if (!match || match.index === undefined) {
        return;
      }
      const line = this.buffer.slice(0, match.index);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      this.handleLine(line);
      if (this.failure) {
        return;
      }
    }
  }

  private handleLine(line: string): void {
    if (!/^\d{3}(?:[ -]|$)/.test(line)) {
      this.fail(new SmtpError("smtp_protocol_error", "SMTP server returned a malformed reply."));
      return;
    }
    this.replyLines.push(line);
    const separator = line[3] ?? " ";
    if (separator === "-") {
      return;
    }
    const reply: SmtpReply = {
      code: Number(line.slice(0, 3)),
      lines: this.replyLines,
    };
    this.replyLines = [];
    this.replies.push(reply);
    this.flush();
  }

  private flush(): void {
    if (!this.pending) {
      return;
    }
    if (this.replies.length > 0) {
      const pending = this.pending;
      this.pending = null;
      pending.resolve(this.replies.shift() as SmtpReply);
      return;
    }
    if (this.failure) {
      const pending = this.pending;
      this.pending = null;
      pending.reject(this.failure);
    }
  }

  private fail(error: Error): void {
    if (!this.failure) {
      this.failure = error;
    }
    this.flush();
  }

  async readReply(): Promise<SmtpReply> {
    const immediate = this.replies.shift();
    if (immediate) {
      return immediate;
    }
    if (this.failure) {
      throw this.failure;
    }
    return await new Promise<SmtpReply>((resolve, reject) => {
      this.pending = { resolve, reject };
      this.flush();
    });
  }

  async write(data: string): Promise<void> {
    const socket = this.socket;
    if (!socket || socket.destroyed) {
      throw new SmtpError("smtp_connection_closed", "SMTP connection is closed.", {
        retryable: true,
      });
    }
    await new Promise<void>((resolve, reject) => {
      socket.write(data, "utf8", (error) => {
        if (error) {
          reject(new SmtpError("smtp_unreachable", "SMTP connection failed.", { retryable: true }));
          return;
        }
        resolve();
      });
    });
  }

  async readExpected(allowed: readonly number[], stage: string): Promise<SmtpReply> {
    const reply = await this.readReply();
    if (!allowed.includes(reply.code)) {
      throw replyFailure(stage, reply);
    }
    return reply;
  }

  async command(line: string, stage: string, allowed: readonly number[]): Promise<SmtpReply> {
    await this.write(`${line}\r\n`);
    return await this.readExpected(allowed, stage);
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    const socket = this.detach();
    if (!socket) {
      return;
    }
    await new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        socket.destroy();
        done();
      }, 250);
      timer.unref?.();
      socket.once("error", done);
      socket.once("close", done);
      if (socket.destroyed) {
        done();
        return;
      }
      socket.end();
    });
  }
}

function replyFailure(stage: string, reply: SmtpReply, kind?: "auth"): SmtpError {
  const transient = reply.code >= 400 && reply.code < 500;
  if (kind === "auth" || /^AUTH/i.test(stage)) {
    return new SmtpError(
      transient ? "smtp_auth_unavailable" : "smtp_auth_failed",
      `SMTP authentication failed (${reply.code}).`,
      { retryable: transient, responseCode: reply.code },
    );
  }
  return new SmtpError(
    transient ? "smtp_unavailable" : "smtp_rejected",
    `SMTP ${stage} was rejected (${reply.code}).`,
    { retryable: transient, responseCode: reply.code },
  );
}

function parseCapabilities(reply: SmtpReply): SmtpCapabilities {
  let startTls = false;
  const authMechanisms = new Set<string>();
  for (const line of reply.lines) {
    const text = line.slice(4).trim();
    if (/^STARTTLS$/i.test(text)) {
      startTls = true;
    }
    if (/^AUTH(?:=|\s)/i.test(text)) {
      const tokens = text
        .replace(/^AUTH(?:=|\s+)/i, "")
        .trim()
        .split(/\s+/)
        .filter((token) => token.length > 0);
      for (const token of tokens) {
        authMechanisms.add(token.toUpperCase());
      }
    }
  }
  return { startTls, authMechanisms: [...authMechanisms] };
}

async function openSocket(options: {
  host: string;
  port: number;
  secure: boolean;
  rejectUnauthorized: boolean;
  timeoutMs: number;
}): Promise<net.Socket | tls.TLSSocket> {
  return await new Promise<net.Socket | tls.TLSSocket>((resolve, reject) => {
    let settled = false;
    const socket = options.secure
      ? tls.connect({
          host: options.host,
          port: options.port,
          ...(net.isIP(options.host) ? {} : { servername: options.host }),
          rejectUnauthorized: options.rejectUnauthorized,
        })
      : net.connect({ host: options.host, port: options.port });
    const finish = (result: { socket?: net.Socket | tls.TLSSocket; error?: Error }): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      socket.removeListener("error", onError);
      if (result.error) {
        socket.destroy();
        reject(result.error);
        return;
      }
      resolve(result.socket as net.Socket | tls.TLSSocket);
    };
    const onError = (): void => {
      finish({
        error: new SmtpError("smtp_unreachable", "SMTP connection failed.", {
          retryable: true,
        }),
      });
    };
    const onReady = (): void => {
      finish({ socket });
    };
    const timer = setTimeout(() => {
      finish({
        error: new SmtpError("smtp_timeout", "SMTP connection timed out.", {
          retryable: true,
        }),
      });
    }, options.timeoutMs);
    timer.unref?.();
    socket.once(options.secure ? "secureConnect" : "connect", onReady);
    socket.once("error", onError);
  });
}

async function upgradeSocketToTls(
  raw: net.Socket,
  host: string,
  rejectUnauthorized: boolean,
  timeoutMs: number,
): Promise<tls.TLSSocket> {
  return await new Promise<tls.TLSSocket>((resolve, reject) => {
    let settled = false;
    const socket = tls.connect({
      socket: raw,
      ...(net.isIP(host) ? {} : { servername: host }),
      rejectUnauthorized,
    });
    const finish = (error?: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      socket.removeListener("error", onError);
      if (error) {
        socket.destroy();
        reject(error);
        return;
      }
      resolve(socket);
    };
    const onError = (): void => {
      finish(
        new SmtpError("smtp_tls_failed", "SMTP STARTTLS negotiation failed.", {
          retryable: false,
        }),
      );
    };
    const onReady = (): void => {
      finish();
    };
    const timer = setTimeout(() => {
      finish(
        new SmtpError("smtp_timeout", "SMTP STARTTLS negotiation timed out.", {
          retryable: true,
        }),
      );
    }, timeoutMs);
    timer.unref?.();
    socket.once("secureConnect", onReady);
    socket.once("error", onError);
  });
}

export class SmtpMailAdapter implements PostmarkClient {
  private readonly host: string;
  private readonly port: number;
  private readonly secure: boolean;
  private readonly user: string | null;
  private readonly pass: string | null;
  private readonly from: string;
  private readonly timeoutMs: number;
  private readonly heloHostname: string;
  private readonly loopback: boolean;
  private readonly rejectUnauthorized: boolean;

  constructor(config: SmtpConfig) {
    if (!config.host || config.host.trim().length === 0) {
      throw new SmtpError("smtp_invalid_config", "SMTP host is required.");
    }
    if (!Number.isInteger(config.port) || config.port <= 0 || config.port > 65_535) {
      throw new SmtpError("smtp_invalid_config", "SMTP port must be between 1 and 65535.");
    }
    const user = config.user?.trim() ? config.user.trim() : null;
    const pass =
      config.pass !== undefined && config.pass !== null && config.pass.length > 0
        ? config.pass
        : null;
    if ((user === null) !== (pass === null)) {
      throw new SmtpError(
        "smtp_invalid_config",
        "SMTP username and password must be provided together.",
      );
    }
    if (!config.from || config.from.trim().length === 0) {
      throw new SmtpError("smtp_invalid_config", "SMTP sender address is required.");
    }
    parseMailbox(config.from);
    this.host = config.host.trim();
    this.port = config.port;
    this.secure = config.secure ?? false;
    this.user = user;
    this.pass = pass;
    this.from = config.from.trim();
    this.timeoutMs =
      config.timeoutMs !== undefined && config.timeoutMs > 0
        ? config.timeoutMs
        : DEFAULT_TIMEOUT_MS;
    this.loopback = isLoopbackHost(this.host);
    this.rejectUnauthorized = config.rejectUnauthorized ?? !this.loopback;
    const rawHostname = (config.hostname ?? osHostname() ?? "localhost")
      .replace(/[^A-Za-z0-9.-]/g, "")
      .slice(0, 255);
    this.heloHostname = rawHostname.length > 0 ? rawHostname : "localhost";
  }

  async send(message: SmtpMailMessage): Promise<SmtpSendResult> {
    const from = parseMailbox(message.from ?? this.from);
    const recipientInputs = Array.isArray(message.to) ? message.to : [message.to];
    if (recipientInputs.length === 0) {
      throw new SmtpError("smtp_invalid_message", "At least one recipient is required.");
    }
    const recipients = recipientInputs.map(parseMailbox);
    const replyTo = message.replyTo ? parseMailbox(message.replyTo) : undefined;
    const date = message.date ?? new Date();
    const idSeed =
      message.idempotencyKey ??
      `${from.address}|${recipients.map((recipient) => recipient.address).join(",")}|${message.subject}|${date.toISOString()}`;
    const digest = sha256Hex(idSeed).slice(0, 24);
    const messageId = `smtp_${digest}`;
    const domain = from.address.split("@")[1] ?? "vif.local";
    const rawMessage = renderMessage({
      from,
      recipients,
      subject: message.subject,
      text: message.text,
      ...(message.html !== undefined ? { html: message.html } : {}),
      ...(replyTo ? { replyTo } : {}),
      ...(message.headers ? { headers: message.headers } : {}),
      date,
      messageId: `<${messageId}@${domain}>`,
    });
    const normalizedRaw = normalizeCrlf(rawMessage);
    const wireMessage = `${dotStuff(normalizedRaw.replace(/\r\n$/, ""))}\r\n.\r\n`;

    const session = new SmtpSession(this.timeoutMs);
    try {
      const socket = await openSocket({
        host: this.host,
        port: this.port,
        secure: this.secure,
        rejectUnauthorized: this.rejectUnauthorized,
        timeoutMs: this.timeoutMs,
      });
      session.attach(socket);
      const greeting = await session.readReply();
      if (greeting.code !== 220) {
        throw replyFailure("greeting", greeting);
      }
      let capabilities = await this.sendEhlo(session);
      if (!this.secure && capabilities.startTls) {
        await session.command("STARTTLS", "STARTTLS", [220]);
        const raw = session.detach();
        const tlsSocket = await upgradeSocketToTls(
          (raw ?? socket) as net.Socket,
          this.host,
          this.rejectUnauthorized,
          this.timeoutMs,
        );
        session.attach(tlsSocket);
        capabilities = await this.sendEhlo(session);
      }
      if (this.user !== null && this.pass !== null) {
        await this.authenticate(session, capabilities);
      }
      await session.command(`MAIL FROM:<${from.address}>`, "MAIL FROM", [250]);
      for (const recipient of recipients) {
        await session.command(`RCPT TO:<${recipient.address}>`, "RCPT TO", [250, 251]);
      }
      await session.command("DATA", "DATA", [354]);
      await session.write(wireMessage);
      const accepted = await session.readExpected([250], "DATA");
      await session.write("QUIT\r\n").catch(() => undefined);
      await session.close();
      return {
        messageId,
        accepted: recipients.map((recipient) => recipient.address),
        responseCode: accepted.code,
        submittedAt: new Date().toISOString(),
      };
    } catch (error) {
      await session.close();
      if (error instanceof SmtpError) {
        throw error;
      }
      throw new SmtpError("smtp_unreachable", "SMTP delivery failed.", { retryable: true });
    }
  }

  private async sendEhlo(session: SmtpSession): Promise<SmtpCapabilities> {
    await session.write(`EHLO ${this.heloHostname}\r\n`);
    const reply = await session.readReply();
    if (reply.code === 250) {
      return parseCapabilities(reply);
    }
    if ([500, 502, 504].includes(reply.code)) {
      await session.command(`HELO ${this.heloHostname}`, "HELO", [250]);
      return { startTls: false, authMechanisms: [] };
    }
    throw replyFailure("EHLO", reply);
  }

  private async authenticate(session: SmtpSession, capabilities: SmtpCapabilities): Promise<void> {
    const user = this.user as string;
    const pass = this.pass as string;
    const mechanisms = capabilities.authMechanisms;
    const usePlain = mechanisms.includes("PLAIN");
    const useLogin = mechanisms.includes("LOGIN");
    if (mechanisms.length > 0 && !usePlain && !useLogin) {
      throw new SmtpError(
        "smtp_auth_unsupported",
        "SMTP server does not support AUTH PLAIN or LOGIN.",
      );
    }
    if (usePlain || mechanisms.length === 0) {
      if (usePlain) {
        const token = Buffer.from(`\u0000${user}\u0000${pass}`, "utf8").toString("base64");
        await session.write(`AUTH PLAIN ${token}\r\n`);
        let reply = await session.readReply();
        if (reply.code === 334) {
          await session.write(`${token}\r\n`);
          reply = await session.readReply();
        }
        if (reply.code !== 235) {
          throw replyFailure("AUTH", reply, "auth");
        }
        return;
      }
    }
    await session.command("AUTH LOGIN", "AUTH", [334]);
    await session.write(`${Buffer.from(user, "utf8").toString("base64")}\r\n`);
    await session.readExpected([334], "AUTH");
    await session.write(`${Buffer.from(pass, "utf8").toString("base64")}\r\n`);
    const reply = await session.readReply();
    if (reply.code !== 235) {
      throw replyFailure("AUTH", reply, "auth");
    }
  }

  async sendEmail(
    _accessToken: string,
    request: PostmarkSendEmailRequest,
  ): Promise<PostmarkSendEmailResult> {
    const from =
      request.fromName && !request.fromEmail.includes("<")
        ? `${request.fromName} <${request.fromEmail}>`
        : request.fromEmail;
    const result = await this.send({
      to: request.to,
      from,
      subject: request.subject,
      text: request.textBody,
      ...(request.htmlBody !== undefined ? { html: request.htmlBody } : {}),
      idempotencyKey: request.idempotencyKey,
    });
    return {
      messageId: result.messageId,
      status: "delivered",
      to: request.to,
      submittedAt: result.submittedAt,
    };
  }
}

export async function sendSmtpMail(
  config: SmtpConfig,
  message: SmtpMailMessage,
): Promise<SmtpSendResult> {
  return await new SmtpMailAdapter(config).send(message);
}
