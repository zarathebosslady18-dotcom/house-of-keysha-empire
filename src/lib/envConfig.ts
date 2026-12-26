import fallbackConfig from '../../firebase-applet-config.json';

export type AppEnvironment = 'development' | 'staging' | 'production';

export interface ClientFirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
  source: 'env' | 'applet-config' | 'unconfigured';
}

export function resolveClientEnvironment(): AppEnvironment {
  const raw = (import.meta.env.VITE_APP_ENV as string | undefined)?.trim().toLowerCase();
  if (raw === 'production' || raw === 'staging' || raw === 'development') {
    return raw;
  }
  return import.meta.env.PROD ? 'production' : 'development';
}

export function resolveClientFirebaseConfig(): ClientFirebaseRuntimeConfig {
  const envApiKey = (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim();
  const envProjectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim();
  const envAuthDomain = (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim();
  const envAppId = (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim();
  const envStorageBucket = (
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined
  )?.trim();
  const envSenderId = (
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined
  )?.trim();
  const envDatabaseId = (
    import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined
  )?.trim();

  const hasEnvOverride = Boolean(envApiKey && envProjectId && envAuthDomain && envAppId);

  if (hasEnvOverride) {
    return {
      apiKey: envApiKey!,
      authDomain: envAuthDomain!,
      projectId: envProjectId!,
      storageBucket: envStorageBucket || `${envProjectId}.firebasestorage.app`,
      messagingSenderId: envSenderId || '',
      appId: envAppId!,
      firestoreDatabaseId: envDatabaseId || '(default)',
      source: 'env',
    };
  }

  // A staging project selector without its matching web config must never
  // fall back to the checked-in AI Studio project. Keep Firebase pointed at
  // the selected project while exposing an honest unconfigured state.
  if (resolveClientEnvironment() === 'staging' && envProjectId) {
    return {
      apiKey: '',
      authDomain: envAuthDomain || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket: envStorageBucket || `${envProjectId}.firebasestorage.app`,
      messagingSenderId: envSenderId || '',
      appId: envAppId || 'staging-unconfigured',
      firestoreDatabaseId: envDatabaseId || '(default)',
      source: 'unconfigured',
    };
  }

  return {
    apiKey: fallbackConfig.apiKey,
    authDomain: fallbackConfig.authDomain,
    projectId: fallbackConfig.projectId,
    storageBucket: fallbackConfig.storageBucket,
    messagingSenderId: fallbackConfig.messagingSenderId,
    appId: fallbackConfig.appId,
    firestoreDatabaseId: fallbackConfig.firestoreDatabaseId || '(default)',
    source: 'applet-config',
  };
}

/**
 * When true, Firestore booking writes include top-level `host` and `recordType` fields.
 * Keep false until the staged Firestore security rules are explicitly reviewed and deployed.
 */
export const ENABLE_TOP_LEVEL_HOST_FIELD =
  (import.meta.env.VITE_FIRESTORE_HOST_FIELD_DEPLOYED as string | undefined)?.trim().toLowerCase() ===
  'true';
