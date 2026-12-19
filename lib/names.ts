// First name from a user's full name as set on their login ("Jane Smith" → "Jane").
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}
