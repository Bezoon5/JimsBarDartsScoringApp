// A tiny stand-in for the public MQTT relays, so tests can run several devices against each other without the internet.
// Call relay(context) for each browser context; every context that shares a `net` hears the others.
const newNet = () => ({ clients: new Set(), kept: new Map() });
const frame = (h, body) => {
  const len = []; let n = body.length;
  do { let d = n % 128; n >>= 7; if (n) d |= 128; len.push(d); } while (n);
  return Buffer.concat([Buffer.from([h, ...len]), body]);
};
const relay = (context, net) => context.routeWebSocket(/mqtt/, (ws) => {
  const me = { ws, topics: new Set() }; let buf = Buffer.alloc(0);
  net.clients.add(me);
  ws.onClose(() => net.clients.delete(me));
  ws.onMessage((m) => {
    buf = Buffer.concat([buf, Buffer.from(m)]);
    while (buf.length > 1) {
      let i = 1, len = 0, mul = 1, d;
      do { d = buf[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
      if (buf.length < i + len) return;
      const type = buf[0] >> 4, retain = buf[0] & 1, b = Buffer.from(buf.subarray(i, i + len));
      buf = buf.subarray(i + len);
      if (type === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      else if (type === 12) ws.send(Buffer.from([0xd0, 0]));
      else if (type === 8) {
        const t = b.toString('utf8', 4, 4 + b.readUInt16BE(2));
        me.topics.add(t); ws.send(Buffer.from([0x90, 3, b[0], b[1], 0]));
        if (net.kept.has(t)) ws.send(frame(0x31, net.kept.get(t)));
      } else if (type === 3) {
        const t = b.toString('utf8', 2, 2 + b.readUInt16BE(0));
        if (retain) net.kept.set(t, b);
        for (const c of net.clients) if (c.topics.has(t)) c.ws.send(frame(0x30, b));
      }
    }
  });
});
module.exports = { newNet, relay };
