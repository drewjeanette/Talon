import { z } from "zod";

// The three shared demo logins sign in with a bare username instead of an
// email, so no message can ever reach a real @tntech.edu mailbox through them.
// Migration 0012 allows exactly these names past the @tntech.edu D1 trigger.
export const DEMO_USERNAMES = ["admin", "supervisor", "student"] as const;

export function isDemoUsername(value: string): boolean {
  return (DEMO_USERNAMES as readonly string[]).includes(value.trim().toLowerCase());
}

export const TNTECH_EMAIL_SUFFIX = "@tntech.edu";

/** Sign-in name: a lowercase @tntech.edu email, or one of the demo usernames. */
export const loginName = z
  .string()
  .trim()
  .toLowerCase()
  .refine((value) => isDemoUsername(value) || (z.string().email().safeParse(value).success && value.endsWith(TNTECH_EMAIL_SUFFIX)), {
    message: "Use a Tennessee Tech email ending in @tntech.edu.",
  });
