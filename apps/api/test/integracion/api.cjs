// Levanta el API real (AppModule + configureApp) contra la rama "pruebas" de Neon.
// Solo se sustituye el correo: las invitaciones quedan en `inbox` en vez de enviarse.
const { Test } = require("@nestjs/testing");
const { assertTestDatabase } = require("../../../../test/datos-de-prueba.cjs");
const { AppModule } = require("../../dist/app.module.js");
const { configureApp } = require("../../dist/app.setup.js");
const { PrismaService } = require("../../dist/modules/prisma/prisma.service.js");
const { MailerService } = require("../../dist/modules/mailer/mailer.service.js");
const { ActivityRemindersService } = require("../../dist/modules/activities/activity-reminders.service.js");

async function startApi() {
  assertTestDatabase();
  const inbox = [];
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailerService)
    .useValue({
      sendInvitation: async (recipient, token) => {
        inbox.push({ ...recipient, token, kind: "invitation" });
      },
      sendPasswordReset: async (recipient, token) => {
        inbox.push({ ...recipient, token, kind: "password-reset" });
      },
      sendActivityReminder: async (recipient, subject, dueAt) => {
        inbox.push({ ...recipient, subject, dueAt, kind: "activity-reminder" });
      },
      sendMention: async (recipient, author, record, path) => {
        inbox.push({ ...recipient, author, record, path, kind: "mention" });
      },
      sendWinApprovalRequest: async (recipient, seller, deal, quoteNumber, path) => {
        inbox.push({ ...recipient, seller, deal, quoteNumber, path, kind: "win-approval" });
      },
    })
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;

  /** Llama al API y devuelve estado, cabeceras y cuerpo JSON (o null si no hay cuerpo). Un FormData viaja como multipart. */
  async function call(path, { method = "GET", body, token, headers = {} } = {}) {
    const multipart = body instanceof FormData;
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body !== undefined && !multipart && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: body === undefined || typeof body === "string" || multipart ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  }

  return { base, call, inbox, prisma: app.get(PrismaService), reminders: app.get(ActivityRemindersService), close: () => app.close() };
}

module.exports = { startApi };
