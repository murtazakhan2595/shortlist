import { describe, expect, test } from "vitest";
import { codeFiles, filesMatching } from "./repo";

// Mail goes out only from the Gmail module, which the apply bot reaches through `pnpm apply email`.
const SEND_CALLS = ["messages.send", "drafts.send", "sendMail", "createTransport"];
const GMAIL_MODULE = "frontend/src/server/gmail/gmail.ts";

describe("mail is sent from one place only", () => {
  const files = codeFiles().filter((file) => file !== GMAIL_MODULE);

  test.each(SEND_CALLS)("no code outside the Gmail module calls %s", (call) => {
    const pattern = new RegExp(`\\b${call.replace(".", "\\.")}\\b`);

    expect(filesMatching(files, pattern)).toEqual([]);
  });
});
