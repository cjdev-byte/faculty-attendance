export function canUseAppWithSession<T extends { mustChangePassword: boolean }>(
  user: T | null | undefined,
): user is T {
  return !!user && !user.mustChangePassword;
}

export function passwordChangeRequiredMessage(): string {
  return "You must change your temporary password before continuing.";
}
