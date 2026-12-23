// Tiny TCP relay: the upstream server only binds 127.0.0.1, so expose it on the
// internal add-on network (no host ports are published) for the Cloudflared add-on.
const net = require('net');
const target = Number(process.env.PORT || 8788);
const listen = Number(process.env.RELAY_PORT || 8789);
net.createServer(c => {
  const u = net.connect(target, '127.0.0.1');
  c.pipe(u).pipe(c);
  c.on('error', () => u.destroy());
  u.on('error', () => c.destroy());
}).listen(listen, '0.0.0.0', () => console.log('[addon] relay 0.0.0.0:' + listen + ' -> 127.0.0.1:' + target));
