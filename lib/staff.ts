// Aqua Consultants staff offered in the visit's attendees list. Anyone
// else (contractors, clients) is typed in by hand. Kept in alphabetical
// order (by first name, as shown).
export const AQUA_STAFF = [
  "Adam Cullen",
  "Andrew Langton",
  "Henry Shone",
  "Jeremiah Adah",
  "Jonathan Parry",
  "Liam Ibbitson",
  "Luke Fallowfield",
  "Majid Saadati",
  "Matthew West",
  "Michael Moriarty",
  "Pat Wilbourn",
  "Toby Loveday",
] as const;

// Attendees are stored as one line, separated by commas, as before.
export function splitAttendees(value: string): string[] {
  return value
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const joinAttendees = (names: string[]) => names.join(", ");
