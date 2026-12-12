// Chuẩn hóa cách viết tên sản phẩm khi admin lưu, ví dụ:
//   "METAL BUILD JUSTICE GUNDAM" -> "Metal Build Justice Gundam"
//   "hg Tieren Space Commander Typ" -> "HG Tieren Space Commander Typ"
// Tên đã viết hỗn hợp (có hoa có thường) thì giữ nguyên, chỉ viết hoa từ chỉ dòng kit ở đầu.

const KEEP = new Set(['HG', 'MG', 'RG', 'PG', 'SD', 'RD', 'MB', 'EG', 'FM', 'GM', 'RX', 'MS', 'ZZ', 'XXX', 'OO', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'GP', 'AGE', 'SEED', 'UC', 'NT', 'ASW', 'G']);
const GRADES = new Set(['HG', 'MG', 'RG', 'PG', 'SD', 'RD', 'MB', 'EG', 'FM']);

// Các cụm luôn viết HOA toàn bộ, viết kiểu nào cũng được
const PHRASES = /\b(metal build|robot spirits?)\b/gi;

export function fixName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim();
  const letters = name.replace(/[^A-Za-z]/g, '');
  const upper = letters.replace(/[^A-Z]/g, '');
  const allCaps = letters.length >= 4 && upper.length / letters.length >= 0.8;
  // Gõ toàn chữ thường (hoặc chỉ hoa mỗi chữ đầu), ví dụ "Rg astray red dragon"
  const lowerOnly = letters.length >= 4 && upper.length <= 1;

  return name
    .split(' ')
    .map((w, i) => {
      // Mã dòng kit (hg, mg, rg, pg, rd, mb...) luôn viết HOA, đứng ở đâu trong tên cũng vậy
      if (GRADES.has(w.toUpperCase())) return w.toUpperCase();
      if (!allCaps && !lowerOnly) return w;
      if (KEEP.has(lowerOnly ? w.toUpperCase() : w)) return w.toUpperCase();
      if (/^\d+(TH|ST|ND|RD)$/.test(w)) return w.toLowerCase();
      if (/\d/.test(w)) return w;
      return w.toLowerCase().replace(/(^|[-/(])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
    })
    .join(' ')
    .replace(PHRASES, (m) => m.toUpperCase());
}