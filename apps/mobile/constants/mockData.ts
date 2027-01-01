import {
  AppSettings,
  CountryCode,
  UserProfile,
} from "../types";

export const COUNTRY_CODES: CountryCode[] = [
  { code: "+1", country: "US", label: "+1 US" },
  { code: "+44", country: "UK", label: "+44 UK" },
  { code: "+33", country: "FR", label: "+33 FR" },
  { code: "+81", country: "JP", label: "+81 JP" },
  { code: "+1", country: "CA", label: "+1 CA" },
  { code: "+61", country: "AU", label: "+61 AU" },
];

export const ONBOARDING_AVATARS = {
  womanGlasses:
    "https://lh3.googleusercontent.com/aida-public/AB6AXuBJOzNMTkXABqut4GvCyElKsKe3GlQs1m2dCOuNqCsQU-jGkToxDNHv7P9ElparCZzdCpBeSpNlZjJKp_t7P68xICNx7gtrBFISdxi5nZoe7Ke1q1DVSNbmiJk8Gh0Sj9vDJj_G94dTcW_p75Rvv6PsA1QeJMPUxC-3aXePcHtphOCwf5sexo1SfaaQKXUPR02jFviQYF8nh216GIFMDUtRVWuUr8yRsdAawUn1yn5u",
  manBeanie:
    "https://lh3.googleusercontent.com/aida-public/AB6AXuBGxLA54cBAsXFe5BxZ8QgxpY840RY4CBklQB2yHYipBWFqKFc4S-thesFHMLvaSrauogoIdN74p2ml-ax1jSbJEPZ6KLkGJuLpeHiUmeuK8NpOLWdvm1PHQQ-Ss4y01ve5wCMmRQVLI0LI78OWYq6Wh7OEOj14g2GP87yIk0zA3T7kqZCa91gW9xpelFJOD01W2Ejsw_9c38nsX00dP_oxrdwLp6zkCT3oXmL6IeKr",
};

export const CURRENT_USER: UserProfile = {
  id: "me",
  name: "Clara Vance",
  username: "claravance",
  bio: "Bookbinder & typographer. Quietly reading in Lisbon.",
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
