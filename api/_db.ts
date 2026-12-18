import { MongoClient, type Db } from 'mongodb';
import type { CloudOpsState, IntegrationDetail, IntegrationStatus } from '../src/shared/types.ts';

let client: MongoClient | null = null;
let db: Db | null = null;
let mongoConnected = false;
let mongoLastError: string | null = null;

export function isMongoConfigured(): boolean {
  const uri = process.env.MONGODB_URI?.trim() || '';
  return uri.length > 0 && !uri.includes('<username>') && !uri.includes('<password>');
}

export function getMongoStatus(): IntegrationDetail {
  const configured = isMongoConfigured();
  const status: IntegrationStatus = !configured
    ? 'not_configured'
    : mongoConnected
    ? 'connected'
    : mongoLastError
    ? 'error'
    : 'configured';

  return {
    configured,
    connected: mongoConnected,
    status,
    mode: mongoConnected ? 'mongodb-atlas' : configured ? 'mongodb-configured' : 'local-json-fallback',
    endpoint: configured ? 'mongodb+srv://*** (configured)' : 'Not configured (MONGODB_URI unset)',
    detail: mongoConnected
      ? `Connected to database "${process.env.MONGODB_DB_NAME || 'cloudops'}"`
      : mongoLastError
      ? `MongoDB unavailable (${mongoLastError}); using fallback store`
      : configured
      ? 'MONGODB_URI configured; awaiting connection check'
      : 'Using local JSON fallback until MONGODB_URI is set',
    ...(mongoLastError ? { error: mongoLastError } : {}),
  };
}

export function markMongoConnectionState(connected: boolean, errorMessage?: string | null): void {
  mongoConnected = connected;
  mongoLastError = connected ? null : (errorMessage ?? mongoLastError);
}

export async function pingMongo(): Promise<IntegrationDetail> {
  if (!isMongoConfigured()) {
    mongoConnected = false;
    mongoLastError = null;
    return getMongoStatus();
  }
  await connectMongo();
  if (db && mongoConnected) {
    try {
      await db.command({ ping: 1 });
      mongoConnected = true;
      mongoLastError = null;
    } catch (err) {
      mongoConnected = false;
      mongoLastError = err instanceof Error ? err.message : 'MongoDB ping failed';
    }
  }
  return getMongoStatus();
}

export async function connectMongo(): Promise<Db | null> {
  if (db && mongoConnected) return db;
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    mongoConnected = false;
    return null;
  }

  try {
    client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 4000,
      connectTimeoutMS: 4000,
    });
    await client.connect();
    const dbName = process.env.MONGODB_DB_NAME?.trim() || 'cloudops';
    db = client.db(dbName);
    await db.command({ ping: 1 });
    mongoConnected = true;
    mongoLastError = null;
    return db;
  } catch (err) {
    mongoConnected = false;
    mongoLastError = err instanceof Error ? err.message : 'MongoDB connection failed';
    return null;
  }
}

export async function loadStateFromMongo(
  createSeed: () => CloudOpsState
): Promise<CloudOpsState> {
  const database = await connectMongo();
  if (!database) {
    return createSeed();
  }

  try {
    const existingProjects = await database.collection('projects').find({}).toArray();
    if (existingProjects.length === 0) {
      const seeded = createSeed();
      await saveStateToMongo(seeded);
      return seeded;
    }

    const [
      projects,
      pipelines,
      instances,
      containers,
      deployments,
      alerts,
      alertRules,
      team,
      notifDoc,
      notificationLogs,
    ] = await Promise.all([
      database.collection('projects').find({}, { projection: { _id: 0 } }).toArray(),
      database.collection('pipelines').find({}, { projection: { _id: 0 } }).sort({ runNumber: -1 }).toArray(),
      database.collection('instances').find({}, { projection: { _id: 0 } }).toArray(),
      database.collection('containers').find({}, { projection: { _id: 0 } }).toArray(),
      database.collection('deployments').find({}, { projection: { _id: 0 } }).toArray(),
      database.collection('alerts').find({}, { projection: { _id: 0 } }).toArray(),
      database.collection('alert_rules').find({}, { projection: { _id: 0 } }).toArray(),
      database.collection('team_members').find({}, { projection: { _id: 0 } }).toArray(),
      database.collection('settings').findOne({ key: 'email_notifications' }, { projection: { _id: 0, key: 0 } }),
      database.collection('notification_logs').find({}, { projection: { _id: 0 } }).toArray(),
    ]);

    const fallback = createSeed();
    return {
      ...fallback,
      projects: projects.length ? (projects as unknown as CloudOpsState['projects']) : fallback.projects,
      pipelines: pipelines.length ? (pipelines as unknown as CloudOpsState['pipelines']) : fallback.pipelines,
      instances: instances.length ? (instances as unknown as CloudOpsState['instances']) : fallback.instances,
      containers: containers.length ? (containers as unknown as CloudOpsState['containers']) : fallback.containers,
      deployments: deployments.length ? (deployments as unknown as CloudOpsState['deployments']) : fallback.deployments,
      alerts: alerts.length ? (alerts as unknown as CloudOpsState['alerts']) : fallback.alerts,
      alertRules: alertRules.length ? (alertRules as unknown as CloudOpsState['alertRules']) : fallback.alertRules,
      team: team.length ? (team as unknown as CloudOpsState['team']) : fallback.team,
      notificationPreferences: notifDoc
        ? (notifDoc as unknown as CloudOpsState['notificationPreferences'])
        : fallback.notificationPreferences,
      notificationLogs: notificationLogs.length
        ? (notificationLogs as unknown as CloudOpsState['notificationLogs'])
        : fallback.notificationLogs,
    };
  } catch (err) {
    mongoLastError = err instanceof Error ? err.message : 'Failed reading MongoDB collections';
    return createSeed();
  }
}

export async function saveStateToMongo(state: CloudOpsState): Promise<void> {
  const database = await connectMongo();
  if (!database) return;

  try {
    const syncCollection = async (name: string, docs: unknown[]) => {
      const col = database.collection(name);
      await col.deleteMany({});
      if (docs.length > 0) {
        await col.insertMany(docs.map((d) => ({ ...(d as Record<string, unknown>) })));
      }
    };

    await Promise.all([
      syncCollection('projects', state.projects),
      syncCollection('pipelines', state.pipelines),
      syncCollection('instances', state.instances),
      syncCollection('containers', state.containers),
      syncCollection('deployments', state.deployments),
      syncCollection('alerts', state.alerts),
      syncCollection('alert_rules', state.alertRules),
      syncCollection('team_members', state.team),
      syncCollection('notification_logs', state.notificationLogs),
      database.collection('settings').updateOne(
        { key: 'email_notifications' },
        { $set: { key: 'email_notifications', ...state.notificationPreferences } },
        { upsert: true }
      ),
    ]);
  } catch (err) {
    mongoLastError = err instanceof Error ? err.message : 'Failed writing MongoDB collections';
  }
}

export async function closeMongo(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
    mongoConnected = false;
  }
}
