import WebSocket from "ws";
import readline from "readline";

const WS_URL = process.env.WS_URL || "ws://localhost:3000";
const MAX_RECONNECT_ATTEMPTS = 12;

let socket = null;
let reconnectAttempts = 0;
let manuallyClosed = false;

let myId = null;      // internal clientId from server
let myUserId = null;  // custom userid chosen by the user
let ready = false;    // true once a userid has been set

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "> ",
});

function connect() {
    if (manuallyClosed) return;

    socket = new WebSocket(WS_URL);

    socket.on("open", () => {
        console.log("Connected to server!");
        reconnectAttempts = 0;
        rl.prompt();
    });

    socket.on("message", (data) => {
        let response;
        try {
            response = JSON.parse(data.toString());
        } catch {
            console.log("Received invalid message from server");
            rl.prompt();
            return;
        }

        switch (response.type) {
            case "welcome":
                myId = response.clientId;
                console.log("\nYour internal ID:", myId);
                console.log(response.message);
                break;

            case "users":
                console.log(
                    "\nOnline users:",
                    response.users.length ? response.users.join(", ") : "(none)"
                );
                break;

            case "private":
                console.log(
                    `\nPrivate message from ${response.senderId}: ${response.message}`
                );
                break;

            case "broadcast":
                console.log(
                    `\n[${response.room}] ${response.senderId}: ${response.message}`
                );
                break;

            case "joined":
                console.log(`\n✓ ${response.message}`);
                break;

            case "left":
                console.log(`\n✓ ${response.message}`);
                break;

            case "myRooms":
                console.log(
                    `\nYour rooms:`,
                    response.rooms.length ? response.rooms.join(", ") : "(none)"
                );
                break;

            case "rooms":
                console.log(
                    "\nAvailable rooms:",
                    response.rooms.length
                        ? response.rooms.map((r) => `${r.name} (${r.members})`).join(", ")
                        : "(none)"
                );
                break;

            case "roomUsers":
                console.log(
                    `\nUsers in ${response.room}:`,
                    response.users.length ? response.users.join(", ") : "(none)"
                );
                break;

            case "history":
                if (response.messages && response.messages.length) {
                    console.log(
                        `\n--- History${response.room ? " in " + response.room : " with " + response.targetId} ---`
                    );
                    response.messages.forEach((m) => {
                        console.log(
                            `  [${new Date(m.timestamp).toLocaleTimeString()}] ${m.senderId}: ${m.message}`
                        );
                    });
                    console.log("--- end of history ---\n");
                } else {
                    console.log(
                        `\nNo history${response.room ? " in " + response.room : " with " + response.targetId}.\n`
                    );
                }
                break;

            case "success":
                console.log(`\n✓ ${response.message}`);
                break;

            case "error":
                console.log(`\n✗ ${response.message}`);
                break;

            case "system":
                console.log(`\n[system] ${response.message}`);
                break;

            default:
                console.log("\nUnknown message:", response);
        }
        rl.prompt();
    });

    socket.on("close", () => {
        console.log("\nDisconnected from server.");
        ready = false;
        if (!manuallyClosed && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            reconnectAttempts += 1;
            const delay = Math.min(1000 * 2 ** (reconnectAttempts - 1), 30000);
            console.log(
                `Reconnecting in ${delay}ms (attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`
            );
            setTimeout(connect, delay);
        } else if (!manuallyClosed) {
            console.log("Reconnection attempts exhausted. Type 'exit' to quit.");
        }
    });

    socket.on("error", (err) => {
        console.error("Socket error:", err.message);
    });
}

rl.on("line", (input) => {
    const trimmed = input.trim();

    if (!trimmed) {
        rl.prompt();
        return;
    }

    // JSON commands, e.g. { "type": "setUserid", "userid": "alice" }
    if (trimmed.startsWith("{")) {
        try {
            const data = JSON.parse(trimmed);
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify(data));
            } else {
                console.log("Not connected to server.");
            }
            if (data.type === "setUserid" && data.userid) {
                myUserId = data.userid;
                ready = true;
                console.log(`Userid set to ${myUserId}. Enter: receiverId message`);
            }
        } catch {
            console.log("Invalid JSON");
        }
        rl.prompt();
        return;
    }

    // Built-in commands
    if (trimmed === "exit" || trimmed === "quit") {
        manuallyClosed = true;
        socket.close();
        rl.close();
        process.exit(0);
    }

    if (trimmed === "help") {
        printHelp();
        rl.prompt();
        return;
    }

    if (trimmed === "users") {
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "getUsers" }));
        } else {
            console.log("Not connected to server.");
        }
        rl.prompt();
        return;
    }

    // join <room>
    if (trimmed.startsWith("join ")) {
        const room = trimmed.substring(5).trim();
        if (!room) {
            console.log("Usage: join <room>");
            rl.prompt();
            return;
        }
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "join", room }));
        } else {
            console.log("Not connected to server.");
        }
        rl.prompt();
        return;
    }

    // leave <room>
    if (trimmed.startsWith("leave ")) {
        const room = trimmed.substring(6).trim();
        if (!room) {
            console.log("Usage: leave <room>");
            rl.prompt();
            return;
        }
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "leave", room }));
        } else {
            console.log("Not connected to server.");
        }
        rl.prompt();
        return;
    }

    // broadcast <room> <message>
    if (trimmed.startsWith("broadcast ")) {
        const rest = trimmed.substring(10).trim();
        const sep = rest.indexOf(" ");
        if (sep === -1) {
            console.log("Usage: broadcast <room> <message>");
            rl.prompt();
            return;
        }
        const room = rest.substring(0, sep);
        const message = rest.substring(sep + 1);
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "broadcast", room, message }));
        } else {
            console.log("Not connected to server.");
        }
        rl.prompt();
        return;
    }

    // rooms - list all rooms
    if (trimmed === "rooms") {
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "rooms" }));
        } else {
            console.log("Not connected to server.");
        }
        rl.prompt();
        return;
    }

    // myRooms - list rooms I'm in
    if (trimmed === "myRooms") {
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "myRooms" }));
        } else {
            console.log("Not connected to server.");
        }
        rl.prompt();
        return;
    }

    // roomUsers <room> - list users in a room
    if (trimmed.startsWith("roomUsers ")) {
        const room = trimmed.substring(10).trim();
        if (!room) {
            console.log("Usage: roomUsers <room>");
            rl.prompt();
            return;
        }
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "roomUsers", room }));
        } else {
            console.log("Not connected to server.");
        }
        rl.prompt();
        return;
    }

    // history <room>          - show recent messages in a room
    // history user <userid>   - show recent private messages with a user
    if (trimmed.startsWith("history ")) {
        const rest = trimmed.substring(8).trim();
        if (rest.startsWith("user ")) {
            const targetId = rest.substring(5).trim();
            if (!targetId) {
                console.log("Usage: history user <userid>");
                rl.prompt();
                return;
            }
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: "getHistory", targetId }));
            } else {
                console.log("Not connected to server.");
            }
            rl.prompt();
            return;
        }
        const room = rest;
        if (!room) {
            console.log("Usage: history <room>");
            rl.prompt();
            return;
        }
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "getHistory", room }));
        } else {
            console.log("Not connected to server.");
        }
        rl.prompt();
        return;
    }

    if (!ready) {
        console.log(
            "Please set your userid first (e.g. { \"type\": \"setUserid\", \"userid\": \"alice\" })"
        );
        rl.prompt();
        return;
    }

    const separator = trimmed.indexOf(" ");
    if (separator === -1) {
        console.log("Format: receiverId message");
        rl.prompt();
        return;
    }

    const targetId = trimmed.substring(0, separator);
    const message = trimmed.substring(separator + 1);

    if (socket.readyState !== WebSocket.OPEN) {
        console.log("Not connected to server.");
        rl.prompt();
        return;
    }

    socket.send(JSON.stringify({ type: "private", targetId, message }));
});

function printHelp() {
    console.log(`
Commands:
  { "type": "setUserid", "userid": "name" }  - set your userid
  receiverId message                          - send a private message
  join <room>                                 - join a chat room
  leave <room>                                - leave a chat room
  broadcast <room> <message>                  - send a message to a room
  users                                       - list online users
  rooms                                       - list all rooms
  myRooms                                     - list rooms you are in
  roomUsers <room>                            - list users in a room
  history <room>                              - show recent messages in a room
  history user <userid>                       - show recent private messages
  help                                        - show this help
  exit / quit                                 - disconnect and exit
`);
}

connect();
