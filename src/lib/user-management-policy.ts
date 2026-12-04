/**
 * A manager may only reset the password of someone whose permissions are a
 * subset of their own. This preserves normal user management while preventing
 * a users.manage account from taking over a higher-privilege account.
 */
export function missingTargetPermissions(
  actorPermissions: readonly string[],
  targetPermissions: readonly string[],
): string[] {
  const actor = new Set(actorPermissions);
  return Array.from(new Set(targetPermissions)).filter((permission) => !actor.has(permission));
}

export function canResetPassword(
  actorPermissions: readonly string[],
  targetPermissions: readonly string[],
): boolean {
  return missingTargetPermissions(actorPermissions, targetPermissions).length === 0;
}
