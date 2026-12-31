export function streetName(address?: string) {
  return address?.split(',')[0].trim().replace(/\s+\d+\s*[a-z]?(?:\s*[-–/]\s*\d+[a-z]?)?$/i, '');
}
