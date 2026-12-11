import type { Role } from "./types";

export function canEditArticles(_role: Role): boolean {
  return true;
}

export function canDeleteArticles(role: Role): boolean {
  return role === "manager" || role === "owner";
}

export function canManageGaps(role: Role): boolean {
  return role === "manager" || role === "owner";
}

export function canUploadPricebook(role: Role): boolean {
  return role === "owner";
}

export function roleLabel(role: Role): string {
  if (role === "owner") return "Owner";
  if (role === "manager") return "Manager";
  return "Employee";
}
