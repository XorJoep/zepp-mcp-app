// Loaded into the server process with --import: replaces the separate relay process and logs memory use.
import net from 'node:net';

// The upstream server only binds 127.0.0.1, so expose it on the internal add-on network
// (no host ports are published) for the Cloudflared add-on.
const target = Number(process.env.PORT || 8788);
const listen = Number(process.env.RELAY_PORT || 8789);
net.createServer(c => {
  const u = net.connect(target, '127.0.0.1');
  c.pipe(u).pipe(c);
  c.on('error', () => u.destroy());
  u.on('error', () => c.destroy());
}).listen(listen, '0.0.0.0', () => console.log('[addon] relay 0.0.0.0:' + listen + ' -> 127.0.0.1:' + target));

// One line per interval, so the log shows which part grows: rss is everything, heap is
// JavaScript objects, external/buffers are memory held outside the JS heap.
const mb = n => Math.round(n / 1048576);
const every = Number(process.env.MEMLOG_MINUTES || 60) * 60000;
const log = () => {
  const m = process.memoryUsage();
  console.log(`[addon] memory rss=${mb(m.rss)}MB heap=${mb(m.heapUsed)}/${mb(m.heapTotal)}MB external=${mb(m.external)}MB buffers=${mb(m.arrayBuffers)}MB`);
};
setTimeout(log, 60000).unref();
setInterval(log, every).unref();

// Daily steps for Home Assistant. A problem here must never stop the MCP server.
if (process.env.PUBLISH_STEPS !== 'false') {
  import('/app/ha-steps.mjs').then(m => m.startStepsFeed())
    .catch(e => console.log('[steps] feed not started: ' + e.message));
}
