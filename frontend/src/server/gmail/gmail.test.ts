import { afterEach, describe, expect, test, vi } from "vitest";
import {
  buildEmail,
  deleteDraft,
  draftExists,
  GMAIL_COMPOSE_SCOPE,
  getGmailAccessToken,
  gmailAddress,
  GmailScopeError,
  sendEmail,
} from "./gmail";
import type { DraftEmail } from "./schemas";

const savedToken = vi.hoisted(() => ({ value: "refresh-token" as string | null }));
vi.mock("@/server/supabase/admin", () => ({
  getAdminClient: () => ({ rpc: async () => ({ data: savedToken.value, error: null }) }),
}));
vi.mock("@/server/env", () => ({
  getServerEnv: () => ({ GOOGLE_CLIENT_ID: "client.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "secret" }),
}));

const EMAIL: DraftEmail = {
  to: "hr@acme.example",
  subject: "Application for the React role",
  body: "Hi team,\n\nMy CV is attached.",
  attachment: { fileName: "CV.pdf", contentType: "application/pdf", content: Buffer.from("%PDF-1.7 test") },
};

/** The subject as a mail client shows it, from its encoded words. */
function decodedSubject(mime: string): string {
  const header = mime.split("\r\n\r\n")[0].match(/^Subject: ([\s\S]*?)\r\n(?! )/m)?.[1] ?? "";
  return [...header.matchAll(/=\?UTF-8\?B\?([^?]*)\?=/g)].map(([, word]) => Buffer.from(word, "base64").toString()).join("");
}

describe("buildEmail", () => {
  test("writes the recipient, subject, body and the attached file", () => {
    const mime = buildEmail(EMAIL);

    expect(mime).toContain("To: hr@acme.example\r\n");
    expect(decodedSubject(mime)).toBe(EMAIL.subject);
    expect(mime).toContain(Buffer.from(EMAIL.body).toString("base64"));
    expect(mime).toContain('Content-Disposition: attachment; filename="CV.pdf"');
    expect(mime).toContain(EMAIL.attachment.content.toString("base64"));
  });

  test("a line break in the subject cannot add a header such as Bcc (hard rule 4)", () => {
    const mime = buildEmail({ ...EMAIL, subject: "Hello\r\nBcc: attacker@evil.example" });
    const headers = mime.split("\r\n\r\n")[0];

    expect(headers).not.toMatch(/^Bcc:/im);
    expect(decodedSubject(mime)).toBe("Hello Bcc: attacker@evil.example");
  });

  test("a long or non-English subject stays readable, in encoded words of at most 75 characters", () => {
    const subject = "Application for the Senior Full-Stack Engineer role — Karachi, Lahore and remote, ünïcödé";
    const mime = buildEmail({ ...EMAIL, subject });

    expect(decodedSubject(mime)).toBe(subject);
    for (const word of mime.match(/=\?UTF-8\?B\?[^?]*\?=/g) ?? []) expect(word.length).toBeLessThanOrEqual(75);
  });

  test("refuses a recipient that is not one email address", () => {
    expect(() => buildEmail({ ...EMAIL, to: "hr@acme.example\r\nBcc: attacker@evil.example" })).toThrow();
  });

  test("keeps every base64 line within 76 characters", () => {
    const mime = buildEmail({ ...EMAIL, attachment: { ...EMAIL.attachment, content: Buffer.alloc(5_000, 7) } });

    expect(mime.split("\r\n").every((line) => line.length <= 998)).toBe(true);
    expect(mime.split("\r\n").filter((line) => /^[A-Za-z0-9+/=]{77,}$/.test(line))).toEqual([]);
  });
});

describe("getGmailAccessToken", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    savedToken.value = "refresh-token";
  });

  function googleAnswers(scope: string) {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ access_token: "access-token", scope })));
  }

  test("returns an access token that allows only gmail.compose", async () => {
    googleAnswers(GMAIL_COMPOSE_SCOPE);

    await expect(getGmailAccessToken()).resolves.toBe("access-token");
  });

  test("refuses a token with any other Gmail permission (X5)", async () => {
    googleAnswers(`${GMAIL_COMPOSE_SCOPE} https://www.googleapis.com/auth/gmail.send`);

    await expect(getGmailAccessToken()).rejects.toThrow(GmailScopeError);
  });

  test("is null before the owner connects Gmail", async () => {
    savedToken.value = null;
    googleAnswers(GMAIL_COMPOSE_SCOPE);

    await expect(getGmailAccessToken()).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("sendEmail", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("posts the whole email to Gmail's send endpoint and returns the message id", async () => {
    const fetchMock = vi.fn(async () => Response.json({ id: "message-1", threadId: "thread-1" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendEmail("access-token", EMAIL)).resolves.toBe("message-1");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.toString()).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    const raw = Buffer.from(JSON.parse(String(init.body)).raw, "base64url").toString();
    expect(raw).toContain("To: hr@acme.example\r\n");
  });
});

describe("drafts left by the nightly run", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("a draft Gmail no longer has was sent or deleted", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Not found", { status: 404 })));
    await expect(draftExists("access-token", "draft-1")).resolves.toBe(false);

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "draft-1" })));
    await expect(draftExists("access-token", "draft-1")).resolves.toBe(true);
  });

  test("deleting a draft that is already gone is fine", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Not found", { status: 404 })));
    await expect(deleteDraft("access-token", "draft-1")).resolves.toBeUndefined();
  });

  test("reads the connected account's address", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ emailAddress: "owner@example.com", messagesTotal: 3 })));
    await expect(gmailAddress("access-token")).resolves.toBe("owner@example.com");
  });
});
