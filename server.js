const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;
const wss = new WebSocketServer({ port: PORT });

console.log("✅ Server running on port", PORT);

const symbols = ["🐶","🐱","🦊","🐻","🐼","🐨","🐸","🐵"];
const rooms = {};

// Fisher–Yates shuffle
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createRoomCode() {
  return Math.random().toString(36).substring(2, 6).toUpperCase();
}

wss.on("connection", ws => {

  ws.on("message", msg => {
    let data;

    // 🔒 Safe JSON parsing
    try {
      data = JSON.parse(msg.toString());
    } catch {
      return;
    }

    /* ================= CREATE ROOM ================= */
    if (data.type === "create") {
      const room = createRoomCode();

      rooms[room] = {
        players: [ws],
        deck: shuffle([...symbols, ...symbols]),
        flipped: [],
        scores: [0, 0],
        turn: 0
      };

      ws.room = room;
      ws.player = 0;

      ws.send(JSON.stringify({
        type: "created",
        room
      }));
    }

    /* ================= JOIN ROOM ================= */
    if (data.type === "join") {
      const room = rooms[data.room];
      if (!room || room.players.length === 2) return;

      room.players.push(ws);
      ws.room = data.room;
      ws.player = 1;

      room.players.forEach(p =>
        p.send(JSON.stringify({
          type: "start",
          deck: room.deck,
          turn: room.turn,
          scores: room.scores
        }))
      );
    }

    /* ================= FLIP CARD ================= */
    if (data.type === "flip") {
      const room = rooms[ws.room];
      if (!room) return;
      if (ws.player !== room.turn) return;
      if (room.flipped.includes(data.index)) return;

      room.flipped.push(data.index);

      room.players.forEach(p =>
        p.send(JSON.stringify({
          type: "flip",
          index: data.index
        }))
      );

      if (room.flipped.length === 2) {
        const [a, b] = room.flipped;

        if (room.deck[a] === room.deck[b]) {
          room.scores[room.turn]++;
          room.flipped = [];
        } else {
          const hide = [...room.flipped];
          room.flipped = [];
          room.turn = room.turn === 0 ? 1 : 0;

          setTimeout(() => {
            room.players.forEach(p =>
              p.send(JSON.stringify({
                type: "resolve",
                hide
              }))
            );
          }, 900);
        }

        room.players.forEach(p =>
          p.send(JSON.stringify({
            type: "state",
            turn: room.turn,
            scores: room.scores
          }))
        );
      }
    }
  });

  /* ================= DISCONNECT ================= */
  ws.on("close", () => {
    if (!ws.room) return;

    const room = rooms[ws.room];
    if (!room) return;

    room.players.forEach(p => {
      if (p !== ws) {
        p.send(JSON.stringify({ type: "end" }));
        p.close();
      }
    });

    delete rooms[ws.room];
  });
});
