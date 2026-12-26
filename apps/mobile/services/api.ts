// Placeholder API service layer — ready for future backend integration.
// Currently returns mock responses without performing live network requests.

import { CURRENT_USER, INITIAL_CONVERSATIONS, INITIAL_DISCOVER_CONTACTS } from "../constants/mockData";
import { Conversation, DiscoverContact, UserProfile } from "../types";

export const apiService = {
  async fetchProfile(): Promise<UserProfile> {
    return Promise.resolve(CURRENT_USER);
  },

  async fetchConversations(): Promise<Conversation[]> {
    return Promise.resolve(INITIAL_CONVERSATIONS);
  },

  async fetchDiscoverContacts(): Promise<DiscoverContact[]> {
    return Promise.resolve(INITIAL_DISCOVER_CONTACTS);
  },
};
