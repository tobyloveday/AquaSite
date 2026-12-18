// Company branding, taken from the Aqua Consultants report template.

export const BRAND = {
  companyName: "Aqua Consultants",
  colours: {
    navy: "124B6C", // titles, table headers
    navyDark: "133F69",
    blue: "39A1CB", // section headings
    green: "8EC14D", // sub-headings
    lightBlue: "BDDFF4", // table label cells
    orange: "F0A33A", // bullets / accents
    grey: "6B7280",
    text: "1F2937",
  },
  font: "Poppins",
  logoUrl: "/brand/logo.png", // 900 x 315
  logoAspect: 900 / 315,
  footerLines: [
    "Company registration number: 06480615",
    "Head Office: Minerva House, 29 East Parade, Leeds, LS1 5PS",
    "Registered address: 80 Station Parade, Harrogate, HG1 1HQ",
  ],
} as const;

export function rgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}
