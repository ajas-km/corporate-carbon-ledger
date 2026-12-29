import mongoose from 'mongoose';
import { createApp } from './app.js';

import { serverConfig } from './config/server.js';

const { port, host, uri, auth } = serverConfig();

let stopping = false;
let modelsReady = false;
let retry;
async function connect() {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
    console.log('MongoDB connected');
  } catch {
    if (stopping) return;
    console.warn('MongoDB unavailable. Retrying in 5 seconds.');
    retry = setTimeout(connect, 5000);
    return;
  }

  try {
    // Register after connecting so initial connection retries cannot time out index creation.
    const models = await import('./models/index.js');
    await Promise.all(Object.values(models).map(Model => Model.init()));
    modelsReady = true;
    console.log('Ledger collections and indexes ready');
  } catch (error) {
    console.error('Model initialization failed. Check MongoDB indexes and restart.', error.code ?? error.name);
  }
}

const app = createApp(async () => {
  if (!modelsReady || mongoose.connection.readyState !== 1) throw new Error('Offline');
  const state = await mongoose.connection.db.admin().command({ hello: 1 }, { timeoutMS: 3000 });
  if (!state.setName || !state.isWritablePrimary) throw new Error('No writable primary');
}, auth);
const server = app.listen(port, host, () => {
  console.log('Ledger API listening on http://' + host + ':' + port);
  void connect();
});

async function shutdown() {
  stopping = true;
  clearTimeout(retry);
  server.close();
  await mongoose.disconnect();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
