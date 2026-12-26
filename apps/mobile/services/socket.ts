// Placeholder WebSocket service layer — ready to connect to the backend WS server later.
// No live socket connections are established while operating in mock UI mode.

type MessageListener = (payload: { senderId: string; message: string }) => void;

class SocketService {
  private connected = false;
  private listeners = new Set<MessageListener>();

  connect(_url?: string) {
    this.connected = false;
  }

  disconnect() {
    this.connected = false;
  }

  isConnected() {
    return this.connected;
  }

  sendPrivateMessage(_targetId: string, _message: string) {
    // Stubbed for UI-only mode
  }

  onMessage(listener: MessageListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const socketService = new SocketService();
