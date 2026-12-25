import { WebSocket } from "ws";

let passed = 0;
let failed = 0;
function assert(cond, msg) {
    if (cond) {
        passed++;
        console.log("PASS:", msg);
    } else {
        failed++;
        console.log("FAIL:", msg);
    }
}

function client(name) {
    const ws = new WebSocket("ws://localhost:3000");
    let id = null;
    const ready = new Promise((resolve) => {
        ws.on("message", (data) => {
            const m = JSON.parse(data.toString());
            if (m.type === "welcome") {
                id = m.clientId;
                ws.send(JSON.stringify({ type: "setUserid", userid: name }));
            }
            if (m.type === "success") resolve(m);
        });
    });
    return { ws, id, ready, send: (o) => ws.send(JSON.stringify(o)) };
}

const c1 = client("alice");
const c2 = client("bob");
const c3 = client("charlie");

function waitFor(ws, type, timeout = 5000) {
    return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timeout waiting " + type)), timeout);
        const handler = (data) => {
            const m = JSON.parse(data.toString());
            if (m.type === type) {
                clearTimeout(t);
                ws.off("message", handler);
                resolve(m);
            }
        };
        ws.on("message", handler);
    });
}

setTimeout(async () => {
    try {
        await Promise.all([c1.ready, c2.ready, c3.ready]);

        // alice and bob join general, send broadcasts
        c1.send({ type: "join", room: "general" });
        c2.send({ type: "join", room: "general" });
        await waitFor(c1.ws, "joined");
        await waitFor(c2.ws, "joined");

        c1.send({ type: "broadcast", room: "general", message: "first message" });
        await waitFor(c2.ws, "broadcast");
        c2.send({ type: "broadcast", room: "general", message: "second message" });
        await waitFor(c1.ws, "broadcast");

        // charlie joins general -> should receive history
        c3.send({ type: "join", room: "general" });
        await waitFor(c3.ws, "joined");
        const hist = await waitFor(c3.ws, "history");
        assert(hist.room === "general", "charlie got history for general");
        assert(hist.messages.length === 2, "charlie got 2 history messages");
        assert(
            hist.messages[0].message === "first message",
            "first history message correct"
        );
        assert(
            hist.messages[1].message === "second message",
            "second history message correct"
        );

        // private messages between alice and bob
        c1.send({ type: "private", targetId: "bob", message: "private hello" });
        await waitFor(c2.ws, "private");
        c2.send({ type: "private", targetId: "alice", message: "private hi back" });
        await waitFor(c1.ws, "private");

        // alice requests private history with bob
        c1.send({ type: "getHistory", targetId: "bob" });
        const privHist = await waitFor(c1.ws, "history");
        assert(privHist.targetId === "bob", "alice got private history with bob");
        assert(privHist.messages.length === 2, "alice got 2 private history messages");
        assert(
            privHist.messages[0].message === "private hello",
            "first private message correct"
        );
        assert(
            privHist.messages[1].message === "private hi back",
            "second private message correct"
        );

        // charlie requests history with nobody (should be empty)
        c3.send({ type: "getHistory", targetId: "alice" });
        const emptyHist = await waitFor(c3.ws, "history");
        assert(emptyHist.messages.length === 0, "charlie/alice have no history");

        console.log(`\n${passed} passed, ${failed} failed`);
        process.exit(failed > 0 ? 1 : 0);
    } catch (e) {
        console.error("TEST ERROR:", e.message);
        process.exit(1);
    }
}, 1500);

setTimeout(() => { console.log("TIMEOUT"); process.exit(1); }, 15000);
