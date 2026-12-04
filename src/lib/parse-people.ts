import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().max(254).email();

/**
 * Parse pasted people, one per line. Accepts:
 *   First, Last, email      First<TAB>Last<TAB>email      First Last <email>      First Last email
 */
export function parsePeople(text: string) {
  const out: { line: string; firstName?: string; lastName?: string; email?: string; problem?: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const emailMatch = line.match(/<?([^\s<>,;]+@[^\s<>,;]+)>?/);
    if (!emailMatch) {
      out.push({ line, problem: "No email address found" });
      continue;
    }
    const email = emailMatch[1].toLowerCase();
    const namePart = line.replace(emailMatch[0], "").replace(/[,;\t]+/g, " ").replace(/\s+/g, " ").trim();
    const [first = "", ...rest] = namePart.split(" ");
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) out.push({ line, problem: "Email doesn't look valid" });
    else if (!first) out.push({ line, email, problem: "Missing first name" });
    else out.push({ line, firstName: first.slice(0, 80), lastName: rest.join(" ").slice(0, 80) || "-", email: parsed.data });
  }
  return out;
}
