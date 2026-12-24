/** The user's Google accounts, as src-tauri/src/google.rs tells them. Pure. */

export interface Account {
  id: string;
  address: string;
  /** Of a company or a school. */
  work: boolean;
  /** The permission has run out, or was taken back. */
  ended: boolean;
}

/** The same as `Google` in google.rs. */
export interface Google {
  client: string;
  /** The project's client is known, so an account can be added with one press. */
  ready: boolean;
  /** The user is on Google's page. */
  waiting: boolean;
  problem: "refused" | "client" | "partial" | "service" | null;
  accounts: Account[];
}

/** The same as `Action` in google.rs. */
export type GoogleAction =
  | { do: "open-page"; page: "api" | "consent" | "client" }
  | { do: "connect"; client: string; secret: string }
  /** `address`: of a lost one, to connect it again. */
  | { do: "add"; address: string | null }
  | { do: "cancel" }
  | { do: "remove"; id: string };

export const NO_GOOGLE: Google = { client: "", ready: false, waiting: false, problem: null, accounts: [] };

/** Google writes a client ID like "123-abc.apps.googleusercontent.com". */
export const isClient = (text: string) => /^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(text.trim());
export const isSecret = (text: string) => /^[!-~]+$/.test(text.trim());

/** One letter for an account: of the person, or of the company. */
export function letterOf({ address, work }: Account): string {
  const [person, place = ""] = address.split("@");
  return ((work ? place : person)[0] ?? "").toUpperCase();
}
