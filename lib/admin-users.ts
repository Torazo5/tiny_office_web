/**
 * Whether a user id is on the list in ADMIN_USER_IDS, which is separated by
 * commas. Without a list nobody is an admin.
 */
export function isListedAdmin(list: string | undefined, userId: string) {
  return userId !== "" && (list ?? "").split(",").some((id) => id.trim().toLowerCase() === userId.toLowerCase());
}
