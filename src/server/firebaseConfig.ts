import fs from 'node:fs';
import path from 'node:path';
import { BRAND_CONFIG } from '../shared/catalog.ts';

export type ServerEnvironment = 'development' | 'staging' | 'production';

export interface ServerFirebaseConfig {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
  bootstrapAdminEmail: string;
  source: 'env' | 'applet-config' | 'unconfigured';
}

export function resolveServerEnvironment(
  env: NodeJS.ProcessEnv = process.env
): ServerEnvironment {
  const explicit = (env.APP_ENV || env.VITE_APP_ENV || '').trim().toLowerCase();
  if (explicit === 'production' || explicit === 'staging' || explicit === 'development') {
    return explicit;
  }
  return env.NODE_ENV === 'production' ? 'production' : 'development';
}

export function loadServerFirebaseConfig(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd()
): ServerFirebaseConfig {
  const bootstrapAdminEmail = (
    env.STAFF_BOOTSTRAP_ADMIN_EMAIL || BRAND_CONFIG.bootstrapAdminEmail
  )
    .trim()
    .toLowerCase();

  const envApiKey = (env.FIREBASE_WEB_API_KEY || env.VITE_FIREBASE_API_KEY || '').trim();
  const envProjectId = (env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const envDatabaseId = (
    env.FIREBASE_DATABASE_ID ||
    env.VITE_FIREBASE_DATABASE_ID ||
    '(default)'
  ).trim();

  if (envApiKey && envProjectId) {
    assertEnvironmentSeparation(resolveServerEnvironment(env), envProjectId, env);
    return {
      apiKey: envApiKey,
      projectId: envProjectId,
      firestoreDatabaseId: envDatabaseId || '(default)',
      bootstrapAdminEmail,
      source: 'env',
    };
  }

  // When deployment-specific Firebase selectors are present but incomplete,
  // do not fall back to the checked-in AI Studio applet configuration. That
  // fallback could silently point staging at the wrong Firebase project.
  if (envApiKey || envProjectId || envDatabaseId !== '(default)') {
    return {
      apiKey: '',
      projectId: '',
      firestoreDatabaseId: envDatabaseId || '(default)',
      bootstrapAdminEmail,
      source: 'unconfigured',
    };
  }

  try {
    const configPath = path.resolve(cwd, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
        apiKey?: string;
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      if (parsed.apiKey && parsed.projectId) {
        assertEnvironmentSeparation(resolveServerEnvironment(env), parsed.projectId, env);
        return {
          apiKey: parsed.apiKey,
          projectId: parsed.projectId,
          firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
          bootstrapAdminEmail,
          source: 'applet-config',
        };
      }
    }
  } catch {
    // Fall through to unconfigured
  }

  return {
    apiKey: '',
    projectId: '',
    firestoreDatabaseId: '(default)',
    bootstrapAdminEmail,
    source: 'unconfigured',
  };
}

/**
 * Guard against accidentally pointing a production runtime at a designated staging Firebase project.
 */
export function assertEnvironmentSeparation(
  appEnv: ServerEnvironment,
  activeProjectId: string,
  env: NodeJS.ProcessEnv = process.env
): void {
  const stagingProjectId = (env.FIREBASE_STAGING_PROJECT_ID || '').trim();
  if (appEnv === 'production' && stagingProjectId && activeProjectId === stagingProjectId) {
    throw new Error(
      `Environment isolation error: APP_ENV=production cannot use staging Firebase project "${stagingProjectId}".`
    );
  }
}
