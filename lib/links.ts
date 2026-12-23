// Project and visit pages use ?id= so the phone can keep one copy of each
// page and open any project or visit offline.
export const projectHref = (id: string) => `/project?id=${encodeURIComponent(id)}`;
export const visitHref = (id: string) => `/visit?id=${encodeURIComponent(id)}`;
