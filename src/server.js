import { createServer } from 'node:http';
import { createApp } from './app.js';
import { OrderStore } from './store.js';

const port = Number(process.env.PORT || 3000);
const app = createApp({ store: new OrderStore() });
const server = createServer(app);
server.listen(port, '0.0.0.0', () => console.log(`Orders API listening on 0.0.0.0:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
