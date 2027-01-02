import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { SmtpError, SmtpMailAdapter } from "./smtp.js";

interface FakeSmtpOptions {
  rejectRecipient?: boolean;
  authMechanisms?: string | null;
}

interface FakeSmtpCaptures {
  mailFrom: string[];
  rcptTo: string[];
  data: string[];
  auth: string[];
  commands: string[];
}

async function createFakeSmtpServer(options: FakeSmtpOptions = {}) {
  const captures: FakeSmtpCaptures = {
    mailFrom: [],
    rcptTo: [],
    data: [],
    auth: [],
    commands: [],
  };
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.setEncoding("utf8");
    let buffer = "";
    let dataMode = false;
    let authStep: "none" | "login-user" | "login-pass" = "none";
    socket.write("220-localhost ESMTP VifTest\r\n220 ready\r\n");

    const respond = (line: string): void => {
      socket.write(`${line}\r\n`);
    };

    const handleCommand = (line: string): void => {
      captures.commands.push(line);
      const upper = line.toUpperCase();
      if (upper.startsWith("EHLO")) {
        const lines = ["250-localhost", "250-8BITMIME"];
        if (options.authMechanisms !== null) {
          const mechanisms = options.authMechanisms ?? "AUTH PLAIN LOGIN";
          if (mechanisms.length > 0) {
            lines.push(`250-${mechanisms}`);
          }
        }
        lines.push("250 OK");
        socket.write(`${lines.join("\r\n")}\r\n`);
        return;
      }
      if (upper.startsWith("HELO")) {
        respond("250 OK");
        return;
      }
      if (upper.startsWith("AUTH PLAIN")) {
        const token = line.slice("AUTH PLAIN ".length).trim();
        captures.auth.push(`PLAIN:${Buffer.from(token, "base64").toString("utf8")}`);
        respond("235 2.7.0 Authentication successful");
        return;
      }
      if (upper === "AUTH LOGIN") {
        authStep = "login-user";
        respond("334 VXNlcm5hbWU6");
        return;
      }
      if (upper.startsWith("MAIL FROM:")) {
        captures.mailFrom.push(line.slice("MAIL FROM:".length).trim());
        respond("250 OK");
        return;
      }
      if (upper.startsWith("RCPT TO:")) {
        captures.rcptTo.push(line.slice("RCPT TO:".length).trim());
        if (options.rejectRecipient) {
          respond("550 5.1.1 Recipient rejected");
        } else {
          respond("250 OK");
        }
        return;
      }
      if (upper === "DATA") {
        respond("354 End data with <CR><LF>.<CR><LF>");
        dataMode = true;
        buffer = "";
        return;
      }
      if (upper === "QUIT") {
        respond("221 Bye");
        socket.end();
        return;
      }
      respond("250 OK");
    };

    const processLine = (line: string): void => {
      if (authStep === "login-user") {
        captures.auth.push(`LOGIN_USER:${Buffer.from(line, "base64").toString("utf8")}`);
        authStep = "login-pass";
        respond("334 UGFzc3dvcmQ6");
        return;
      }
      if (authStep === "login-pass") {
        captures.auth.push(`LOGIN_PASS:${Buffer.from(line, "base64").toString("utf8")}`);
        authStep = "none";
        respond("235 2.7.0 Authentication successful");
        return;
      }
      handleCommand(line);
    };

    socket.on("data", (chunk: string) => {
      buffer += chunk;
      if (dataMode) {
        const end = buffer.indexOf("\r\n.\r\n");
        if (end === -1) {
          return;
        }
        captures.data.push(buffer.slice(0, end));
        buffer = buffer.slice(end + "\r\n.\r\n".length);
        dataMode = false;
        respond("250 2.0.0 Queued");
      }
      for (;;) {
        const index = buffer.indexOf("\r\n");
        if (index === -1) {
          return;
        }
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (line.length > 0) {
          processLine(line);
        }
      }
    });
    socket.on("close", () => {
      sockets.delete(socket);
    });
    socket.on("error", () => {
      sockets.delete(socket);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    port,
    captures,
    close: async () => {
      for (const socket of sockets) {
        socket.destroy();
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

const servers: Array<Awaited<ReturnType<typeof createFakeSmtpServer>>> = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

describe("SMTP mail adapter", () => {
  it("delivers plain SMTP mail to a local fake server with envelope, headers, and dot-stuffing", async () => {
    const server = await createFakeSmtpServer();
    servers.push(server);
    const adapter = new SmtpMailAdapter({
      host: "127.0.0.1",
      port: server.port,
      from: "Maison Orme <reservations@maison-orme.example>",
      timeoutMs: 5_000,
    });
    const result = await adapter.send({
      to: "guest@example.test",
      subject: "Reservation confirmed",
      text: "Bonjour Camille,\r\nVotre table est prête.\r\n.leading dot\r\nMerci",
      idempotencyKey: "ntf_smtp_test",
    });
    expect(result.messageId).toMatch(/^smtp_[a-f0-9]{24}$/);
    expect(result.accepted).toEqual(["guest@example.test"]);
    expect(server.captures.mailFrom).toEqual(["<reservations@maison-orme.example>"]);
    expect(server.captures.rcptTo).toEqual(["<guest@example.test>"]);
    expect(server.captures.commands[0]).toMatch(/^EHLO /);
    expect(server.captures.data).toHaveLength(1);
    const raw = server.captures.data[0] ?? "";
    expect(raw).toContain('From: "Maison Orme" <reservations@maison-orme.example>');
    expect(raw).toContain("To: guest@example.test");
    expect(raw).toContain("Subject: Reservation confirmed");
    expect(raw).toContain(`Message-ID: <${result.messageId}@maison-orme.example>`);
    expect(raw).toContain("MIME-Version: 1.0");
    expect(raw).toContain("Content-Type: text/plain; charset=utf-8");
    expect(raw).toContain("Bonjour Camille,");
    expect(raw).toContain("..leading dot");
    expect(raw).not.toContain("\r\n.\r\n");
  });

  it("authenticates with AUTH PLAIN and AUTH LOGIN when credentials are configured", async () => {
    const server = await createFakeSmtpServer();
    servers.push(server);
    const plainAdapter = new SmtpMailAdapter({
      host: "localhost",
      port: server.port,
      user: "mailer",
      pass: "smtp-secret",
      from: "reservations@maison-orme.example",
      timeoutMs: 5_000,
    });
    await plainAdapter.send({
      to: "guest@example.test",
      subject: "Auth test",
      text: "Body",
    });
    expect(server.captures.auth).toContain("PLAIN:\u0000mailer\u0000smtp-secret");

    await server.close();
    servers.length = 0;

    const loginServer = await createFakeSmtpServer({ authMechanisms: "AUTH LOGIN" });
    servers.push(loginServer);
    const loginAdapter = new SmtpMailAdapter({
      host: "127.0.0.1",
      port: loginServer.port,
      user: "mailer",
      pass: "login-secret",
      from: "reservations@maison-orme.example",
      timeoutMs: 5_000,
    });
    await loginAdapter.send({
      to: "guest@example.test",
      subject: "Login auth",
      text: "Body",
    });
    expect(loginServer.captures.auth).toEqual(["LOGIN_USER:mailer", "LOGIN_PASS:login-secret"]);
  });

  it("reports rejected recipients and unreachable servers as sanitized SMTP errors", async () => {
    const server = await createFakeSmtpServer({ rejectRecipient: true });
    servers.push(server);
    const adapter = new SmtpMailAdapter({
      host: "127.0.0.1",
      port: server.port,
      from: "reservations@maison-orme.example",
      timeoutMs: 5_000,
    });
    const rejection = await adapter
      .send({
        to: "secret.guest@example.test",
        subject: "Private subject",
        text: "Private body",
      })
      .catch((error: unknown) => error);
    expect(rejection).toBeInstanceOf(SmtpError);
    const smtpError = rejection as SmtpError;
    expect(smtpError.code).toBe("smtp_rejected");
    expect(smtpError.retryable).toBe(false);
    expect(smtpError.responseCode).toBe(550);
    expect(smtpError.message).not.toContain("secret.guest");
    expect(smtpError.message).not.toContain("Private");

    const unreachable = await new SmtpMailAdapter({
      host: "127.0.0.1",
      port: 1,
      from: "reservations@maison-orme.example",
      timeoutMs: 1_000,
    })
      .send({ to: "guest@example.test", subject: "Subject", text: "Body" })
      .catch((error: unknown) => error);
    expect(unreachable).toBeInstanceOf(SmtpError);
    expect((unreachable as SmtpError).retryable).toBe(true);
    expect((unreachable as SmtpError).code).toBe("smtp_unreachable");
  });
});
