export class ConfigError extends Error {
  readonly missingKeys: readonly string[];

  constructor(missingKeys: readonly string[]) {
    super(`Missing required environment variables: ${missingKeys.join(", ")}`);
    this.name = "ConfigError";
    this.missingKeys = missingKeys;
  }
}

type EnvRecord = Readonly<Record<string, string | undefined>>;

function requireKeys<const K extends string>(env: EnvRecord, keys: readonly K[]): Record<K, string> {
  const missing: K[] = [];
  const values = {} as Record<K, string>;
  for (const key of keys) {
    const value = env[key];
    if (typeof value !== "string" || value.trim().length === 0) {
      missing.push(key);
    } else {
      values[key] = value;
    }
  }
  if (missing.length > 0) {
    throw new ConfigError(missing);
  }
  return values;
}

export interface WebConfig {
  readonly databaseUrl: string;
  readonly webhookSecret: string;
}

export function parseWebConfig(env: EnvRecord = process.env): WebConfig {
  const values = requireKeys(env, ["DATABASE_URL", "GITHUB_WEBHOOK_SECRET"] as const);
  return {
    databaseUrl: values.DATABASE_URL,
    webhookSecret: values.GITHUB_WEBHOOK_SECRET,
  };
}

export interface WorkerConfig {
  readonly databaseUrl: string;
  readonly githubAppId: string;
  readonly githubAppPrivateKeyBase64: string;
  readonly findingHmacSecret: string;
}

export interface MigrationConfig {
  readonly databaseUrl: string;
}

export function parseMigrationConfig(env: EnvRecord = process.env): MigrationConfig {
  const values = requireKeys(env, ["DATABASE_URL"] as const);
  return { databaseUrl: values.DATABASE_URL };
}

export function parseWorkerConfig(env: EnvRecord = process.env): WorkerConfig {
  const values = requireKeys(env, [
    "DATABASE_URL",
    "GITHUB_APP_ID",
    "GITHUB_APP_PRIVATE_KEY_BASE64",
    "FINDING_HMAC_SECRET",
  ] as const);
  return {
    databaseUrl: values.DATABASE_URL,
    githubAppId: values.GITHUB_APP_ID,
    githubAppPrivateKeyBase64: values.GITHUB_APP_PRIVATE_KEY_BASE64,
    findingHmacSecret: values.FINDING_HMAC_SECRET,
  };
}
