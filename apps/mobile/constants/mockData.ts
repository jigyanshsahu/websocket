import {
  AppSettings,
  Conversation,
  CountryCode,
  DiscoverContact,
  Message,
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
  avatar:
    "https://lh3.googleusercontent.com/aida-public/AB6AXuDkUUfb01sGj_UIKREzpZo-vL2bNbBEXRpPzfnx6Wb8XR0eft-1yUwVlycmjJ9LzZY61VbUjrtGM43SCMKFs84nH9Jz5A5Bnm2ACKuyJ2QJBHkrlrZ4jjX84IVt8dDaTaQChUWuQCzvzQxPxWYN0wYBwx5uLsygZmyMvQ-Rk8CKl_EoD_9_-AJww7AViA997_TPjIV3kKrJ9Ux3qMH7TzvK5etk1uiE6Yrt-tfAxegm",
  verifiedDevices: 2,
  passcodeLabel: "Face ID & 6-digit PIN",
  blockedCount: 0,
};

export const INITIAL_CONVERSATIONS: Conversation[] = [
  {
    id: "clara-vance",
    name: "Clara Vance",
    username: "@claravance",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuC3-q_Aiultxou7f2A1Qu3m5fzzE3x8E0lrv2WA1tJWkXkTZI5_rhWrdrNO_Ofr9r7c0Ae2Rr-nnULXWrgFZ6Y3dDvWj4oUlVWvWlgh8gRyKx3TAGZ9ZK2-eQyRTFw6PPM1r-9YafA44vSRoVNsLdx2Yi9ac9Fmn1bMy4e-rt8gcWTEsLn5kxCPQy5TE3MkrTi3_qX6bplr99SiuB0FQBBXpdxTafBf9N20H1BTP8af",
    lastMessage: "Sent over the revised gallery notes for Thursday's...",
    timestamp: "9:42 AM",
    unread: true,
    unreadAccent: "secondary",
    online: true,
    isTyping: false,
  },
  {
    id: "julian-mercer",
    name: "Julian Mercer",
    username: "@jmercer",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuCC7bYfeX2ptHXTjuxWRe9jhW-8ecl2nIBI6zgEn88s-Yjnjqfyd2wRe6erjIhnyOsv2mA_1i-E9Bs-Hi21Nsmr2rVAXVlVtGJyC_MR40Za3rtKBN_0khUyIYZueikechFVZ5AFbVNttJYbCNibrsaFXFqzO27jVFXSrC2UiUxAnAq_v_eVYT_pzuSMTonJjPwCCgtczDsZdjw2dPzjeZrs5fKyj-_MpfaF-B4A01iZ",
    lastMessage: "Let's meet at the bookshop on Mercer around noon.",
    timestamp: "8:15 AM",
    unread: true,
    unreadAccent: "tertiary",
    online: false,
    lastSeen: "Last seen 5m ago",
    isTyping: false,
  },
  {
    id: "sora-takahashi",
    name: "Sora Takahashi",
    username: "@sorat",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuBTITrBOi_Z5mtZV7EEN_fyctf97Ls1TxtubacyqiBWz2pDRIgLDNxVNsIb1fNYCmlHAWx-KJc-nXGrsentD0cXm2HJD3rOEPWddUxozE_7Kl5Jjh7vvmpZ8zRwOwxSY6zWKH11tovt_KTUo1OK5nVkzX3ljMyunxSkKDZfc6mr2m9L24f4Z0dT_sTn0VOvz7pBwMPa7HLlXEcnDw8XcIFTvQFRuB1lPFq2tzmUseuN",
    lastMessage: "Thank you for the paper samples—they arrived safely.",
    timestamp: "Yesterday",
    unread: false,
    online: true,
    isTyping: false,
  },
  {
    id: "arthur-pendelton",
    name: "Arthur Pendelton",
    username: "@apendelton",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuCKjmxfuhq71RFiQB965jMZL3Q5gRn3plnqfo68Y1BtmkNmRNvEr-A18XR6_9RfagLOBiPkoaSYLZXV678oJgI9AMtihCT5AnkoMJgTidKKGTW-kTEm2wvL-4nkR0JyVQ3rEhg6ANToE0xTLFS_8xirER_18diJXZg6H7-KZtjABUnNCMwj_FW2imMEMCCQlHX4OYW9mVFBc8lCQfs-4L8TIZLUsYwliuJPTE41KYlH",
    lastMessage: "The autumn issue proof is ready for your final look.",
    timestamp: "Oct 22",
    unread: false,
    online: false,
    lastSeen: "Last seen 1h ago",
    isTyping: false,
  },
  {
    id: "elena-rostova",
    name: "Elena Rostova",
    username: "@elena.v",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuC_QuAX2qM70-h5Q1VKYYUfqXUB6ugj9zEKpTBROXyVPHi0LR090Iy0n0iIJ4KmnGoG4lUA2qfAoUkvTl0Y4sIJhI-VmiYrElAihHsRK1WLBhXkkCVd8E8VrHW427EbeDkBkuTTXN8c_prcwWTLWc_giHZ228tHsQ9RsMJnaMNy7nS34DYhbOFO3z-U9vFuzQmmrZDtzR5W8KUE2uNx-OGQClSNAJ49N7lYO2EdpSDn",
    lastMessage: "I'll bring the film negatives when I'm in town next week.",
    timestamp: "Oct 20",
    unread: false,
    online: false,
    lastSeen: "Last seen 3h ago",
    isTyping: true,
  },
];

export const INITIAL_MESSAGES: Record<string, Message[]> = {
  "elena-rostova": [
    {
      id: "m-1",
      senderId: "elena-rostova",
      text: "Good morning. Did you get a chance to look over the galley proofs for the autumn issue?",
      timestamp: "09:42 AM",
      isOwn: false,
    },
    {
      id: "m-2",
      senderId: "me",
      text: "I did—just finished reading through the essays with my morning coffee.",
      timestamp: "09:48 AM",
      isOwn: true,
      status: "read",
    },
    {
      id: "m-3",
      senderId: "me",
      text: "The pacing on page 14 feels much calmer now. The extra whitespace really lets the photography breathe.",
      timestamp: "09:48 AM",
      isOwn: true,
      status: "read",
    },
    {
      id: "m-4",
      senderId: "elena-rostova",
      text: "That was exactly what I hoped. Let’s keep the margins generous when we send it to print this afternoon.",
      timestamp: "10:03 AM",
      isOwn: false,
    },
    {
      id: "m-5",
      senderId: "me",
      text: "Agreed. I’ll sign off on the final layout by two.",
      timestamp: "10:05 AM",
      isOwn: true,
      status: "sent",
    },
  ],
  "clara-vance": [
    {
      id: "c-1",
      senderId: "clara-vance",
      text: "Good morning! Did the revised gallery notes arrive in your inbox?",
      timestamp: "09:38 AM",
      isOwn: false,
    },
    {
      id: "c-2",
      senderId: "me",
      text: "Yes, just reading through them now. The typography selections look crisp.",
      timestamp: "09:40 AM",
      isOwn: true,
      status: "read",
    },
    {
      id: "c-3",
      senderId: "clara-vance",
      text: "Sent over the revised gallery notes for Thursday's opening.",
      timestamp: "09:42 AM",
      isOwn: false,
    },
  ],
  "julian-mercer": [
    {
      id: "j-1",
      senderId: "julian-mercer",
      text: "Let's meet at the bookshop on Mercer around noon.",
      timestamp: "08:15 AM",
      isOwn: false,
    },
  ],
  "sora-takahashi": [
    {
      id: "s-1",
      senderId: "me",
      text: "Just checking if the cotton rag swatches reached Kyoto okay?",
      timestamp: "Yesterday",
      isOwn: true,
      status: "read",
    },
    {
      id: "s-2",
      senderId: "sora-takahashi",
      text: "Thank you for the paper samples—they arrived safely.",
      timestamp: "Yesterday",
      isOwn: false,
    },
  ],
  "arthur-pendelton": [
    {
      id: "a-1",
      senderId: "arthur-pendelton",
      text: "The autumn issue proof is ready for your final look.",
      timestamp: "Oct 22",
      isOwn: false,
    },
  ],
};

export const INITIAL_DISCOVER_CONTACTS: DiscoverContact[] = [
  {
    id: "clara-vance",
    name: "Clara Vance",
    username: "@claravance",
    bio: "Bookbinder & essayist in Lisbon.",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuAf4z6mJ4seiXP1xfSTvfbZ_hxlvYhJhx_8HGGP-_kzHogo8gpmqBWdfH-QCb6gJRUQbNVU1DKPMSSU7wpULU3XVstClMmnxfmHzCUSVSsvaHp46JqTKupFXauc8br__LrQsCHnAPdYCSMHJP7Prfmg6v5FlYZaEc1JDM710cgdlk9r8Q6G3cw9Lyxs-kdH65lVRam4sDzFNP8WSnAsnEY2GWzPsGLNqlSD3b9nydx4",
    added: false,
  },
  {
    id: "julian-thorne",
    name: "Julian Thorne",
    username: "@jthorne",
    bio: "Architectural photographer & archivist.",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuBmVCuyiOPcHN4b19-S_viPtMoc97dl9NtwSsu1JLYGl3gC6uVY5QN3AjRHJfNSGrfPgzyikVBwAwzp2-J_XjIT7Ogk_438WuSyt2i9gHGJbXorH13cwGybPdqnQTNEWwAdkT8nwVD8eTfOHDflO77ratqyoUfd6EJieTXnW4pyJJ6mys25SAkFAHdPx9Nxu3EJLSn7pdRjHC1U3bVce2L6OUz0j6bxOKX_PUEClvyz",
    added: false,
  },
  {
    id: "sora-takahashi",
    name: "Sora Takahashi",
    username: "@sorat",
    bio: "Type designer & ceramicist.",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuBHPxeqUh3giSkStdmegv6qRe8qQHQuM8EcSKkgkkutiCI7dAy2tA6ThaKE_8LecijjAIvz5VgDMi-b7A0lp4QagphhomwLspEF8SCSI4STAkkWPKE3r1XxwnCNHzupRIMroYNIwOOtYoYck3YxSDRDTqsDifGOdwjxnCXW54XAngEqhrug6bta1_XRSxQKIcur1SCjyz3-LFnW3A-aVyh8J28u-78GaZhO-kZMyJSv",
    added: false,
  },
  {
    id: "mateo-silva",
    name: "Mateo Silva",
    username: "@msilva",
    bio: "Soundscape composer & field recordist.",
    avatar:
      "https://lh3.googleusercontent.com/aida-public/AB6AXuDOPWxpkn8CkD37FI9of9vbnX5DauATYA3m7iIoW2FsckZKoiT-PXOW1_FzftVmcC4-LVBvwoVBwCKWIoGAEKOZMp1-empacSCJOR8aSWc15lcRJh8xlghf0gmn9m4GohY2WuvVRUL9mnSy1AYfPRWFM-kYvyRZSv2x4tpqZJP2Z8DOWhpE96LUKlCYLfc-AMF7EzNpbVCxRzAFc9VgsOQUTpVMpJnDktbkWdxcKzIJ",
    added: false,
  },
];

export const INITIAL_SETTINGS: AppSettings = {
  readReceipts: true,
  messagePreviews: false,
  appearance: "light",
  blockedUsersCount: 3,
  activeDevicesCount: 2,
  e2eeVerified: true,
};
