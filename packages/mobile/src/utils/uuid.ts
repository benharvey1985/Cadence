// RFC 4122 v4 UUID from Math.random. WatermelonDB ids must be lowercase UUIDs
// because the backend sync push validates record ids against a UUID regex.
// shortcut: not cryptographically random — these ids are record identifiers,
// never secrets or capability tokens. Move to expo-crypto if that changes.
export function randomUuid(): string {
  const bytes = new Array<number>(16);
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
