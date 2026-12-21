import mongoose from 'mongoose';
import { createApp } from './app.js';

const port = Number(process.env.PORT || 5000);
const uri = process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27018/carbon_ledger?replicaSet=rs0&directConnection=true';

let stopping = false;
let retry;
async function connect() {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
    console.log('MongoDB connected');
  } catch {
    if (stopping) return;
    console.warn('MongoDB unavailable. Retrying in 5 seconds.');
    retry = setTimeout(connect, 5000);
  }
}

const app = createApp(async () => {
  if (mongoose.connection.readyState !== 1) throw new Error('Offline');
  const state = await mongoose.connection.db.admin().command({ hello: 1 }, { timeoutMS: 3000 });
  if (!state.setName || !state.isWritablePrimary) throw new Error('No writable primary');
});
const server = app.listen(port, '127.0.0.1', () => {
  console.log('Ledger API listening on http://127.0.0.1:' + port);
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
