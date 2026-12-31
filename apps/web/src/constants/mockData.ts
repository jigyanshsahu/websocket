import { AppSettings, CountryCode, UserProfile } from "../types";

export const COUNTRY_CODES: CountryCode[] = [
  { code: "+1", country: "US", label: "+1 US" },
  { code: "+44", country: "UK", label: "+44 UK" },
  { code: "+33", country: "FR", label: "+33 FR" },
  { code: "+81", country: "JP", label: "+81 JP" },
  { code: "+1", country: "CA", label: "+1 CA" },
  { code: "+61", country: "AU", label: "+61 AU" },
];

export const CURRENT_USER: UserProfile = {
  id: "me",
  name: "KRYPT User",
  username: "krypt_user",
  bio: "Zero-knowledge encrypted messaging",
  avatar: "",
  blockedCount: 0,
  activeSessionsCount: 1,
};

export const INITIAL_SETTINGS: AppSettings = {
  readReceipts: true,
  messagePreviews: true,
  linkPreviews: true,
  appearance: "light",
};
