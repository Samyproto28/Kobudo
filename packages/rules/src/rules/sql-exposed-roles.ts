export const EXPOSED_SQL_ROLES = ["anon", "authenticated", "public"] as const;

export type ExposedSqlRole = (typeof EXPOSED_SQL_ROLES)[number];

export function exposedSqlRolesFor(roles: readonly string[]): readonly ExposedSqlRole[] {
  const roleSet = new Set(roles);
  return EXPOSED_SQL_ROLES.filter((role) => roleSet.has(role));
}
