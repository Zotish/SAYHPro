/** What each kind of expense is called, by the word it is kept under: in English and in Twi. */
const NAMES: Record<string, readonly [string, string]> = {
  "Shop Rent": ["Shop Rent", "Dukan Ka (Rent)"],
  Electricity: ["Electricity", "Anyinam Ahoɔden (ECG)"],
  Salary: ["Salary", "Akatua (Salary)"],
  Transport: ["Transport", "Kwantuo Ka"],
  Food: ["Food", "Aduane"],
  Maintenance: ["Maintenance", "Nnoɔma Siesie"],
  Marketing: ["Marketing", "Dawubɔ"],
  Miscellaneous: ["Other", "Nketewa"],
  "School Fees": ["School Fees", "Sukuu Ka"],
  "Family Support": ["Family Support", "Abusua Mmoa"],
  "Personal Emergency": ["Emergency", "Emergency"],
  "Donations & Gifts": ["Gifts & Donations", "Akyɛdeɛ & Mmoa"],
  "Personal Withdrawal": ["Cash for self", "Sika a Woyii"],
  "Other Non-Business": ["Other", "Foforɔ"],
};

export const expenseName = (category: string, isBn = false): string => NAMES[category]?.[isBn ? 1 : 0] ?? category;
