import mongoose from 'mongoose';
import { seedAdmin, SeedError } from './admin.js';
import { seedCatalog } from './catalog.js';
import * as models from '../models/index.js';

const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, MONGODB_URI } = process.env;
const localUri = 'mongodb://127.0.0.1:27018/carbon_ledger?replicaSet=rs0&directConnection=true';
try {
  if (process.env.NODE_ENV === 'production' || (MONGODB_URI && MONGODB_URI !== localUri)) {
    throw new SeedError('Demo seeding is limited to the local Docker database.');
  }
  await mongoose.connect(localUri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all(Object.values(models).map(Model => Model.init()));
  if (process.argv[2] === 'admin') {
    console.log('System administrators created:', await seedAdmin(SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD));
  } else if (process.argv[2] === 'catalog') {
    console.log('Demo records created:', await seedCatalog(SEED_ADMIN_EMAIL));
  } else {
    throw new SeedError('Use seed:admin or seed:catalog.');
  }
} catch (error) {
  console.error(error instanceof SeedError ? error.message : 'Seed failed: ' + error.name);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
