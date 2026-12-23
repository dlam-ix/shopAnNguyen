// Chuẩn hóa cách viết tên sản phẩm khi admin lưu, ví dụ:
//   "METAL BUILD JUSTICE GUNDAM" -> "Metal Build Justice Gundam"
//   "hg Tieren Space Commander Typ" -> "HG Tieren Space Commander Typ"
// Tên đã viết hỗn hợp (có hoa có thường) thì giữ nguyên, chỉ viết hoa từ chỉ dòng kit ở đầu.

const KEEP = new Set(['HG', 'MG', 'RG', 'PG', 'SD', 'RD', 'MB', 'EG', 'FM', 'GM', 'RX', 'MS', 'ZZ', 'XXX', 'OO', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'GP', 'AGE', 'SEED', 'UC', 'NT', 'ASW', 'G']);
// Mã dòng sản phẩm (giống tag trong nhóm "Dòng sản phẩm") luôn viết HOA khi nhập tên: hg, mgsd, 30mm...
// Muốn thêm mã mới thì thêm vào danh sách này.
const GRADES = new Set([
  'HG', 'MG', 'RG', 'PG', 'SD', 'RD', 'MB', 'EG', 'FM',
  'HGBC', 'HGUC', 'HGCE', 'HGAC', 'HGFC', 'HGAGE', 'HGIBO', 'HGBF', 'HGBD', 'HGGB', 'HGTO', 'HGGTO',
  'MGSD', 'MGEX', 'MSE', 'FRS', 'GFF', 'RE/100', '30MM', '30MP', '30MS', '30MF', '30MN',
]);

// Các cụm luôn viết HOA toàn bộ, viết kiểu nào cũng được
const PHRASES = /\b(metal build|robot spirits?)\b/gi;

export const PRODUCT_GROUP = 'Dòng sản phẩm';

/**
 * extra: tên các tag trong nhóm "Dòng sản phẩm" (lấy từ database). Tag nào thêm vào nhóm này cũng tự được
 * viết HOA trong tên sản phẩm. Chỉ nhận tag 1 từ (không có khoảng trắng), ví dụ HGBC, 30MM, MGSD.
 */
export function fixName(raw: string, extra?: Iterable<string>): string {
  const codes = new Set(GRADES);
  if (extra) for (const t of extra) { const u = String(t).trim().toUpperCase(); if (u && !/\s/.test(u) && u.length <= 14) codes.add(u); }
  const name = raw.replace(/\s+/g, ' ').trim();
  const letters = name.replace(/[^A-Za-z]/g, '');
  const upper = letters.replace(/[^A-Z]/g, '');
  const allCaps = letters.length >= 4 && upper.length / letters.length >= 0.8;
  // Gõ toàn chữ thường (hoặc chỉ hoa mỗi chữ đầu), ví dụ "Rg astray red dragon"
  const lowerOnly = letters.length >= 4 && upper.length <= 1;

  return name
    .split(' ')
    .map((w) => {
      // Mã dòng kit (hg, mg, rg, pg, rd, mb...) luôn viết HOA, đứng ở đâu trong tên cũng vậy
      if (codes.has(w.toUpperCase())) return w.toUpperCase();
      // Dạng "hgbc/optionset": phần mã trước dấu / viết hoa, phần sau viết hoa chữ đầu
      const [head, ...rest] = w.split('/');
      if (rest.length && codes.has(head.toUpperCase()) && head.toUpperCase() !== 'RE') {
        return [head.toUpperCase(), ...rest.map((r) => r.charAt(0).toUpperCase() + r.slice(1))].join('/');
      }
      // Tên gõ toàn hoa hoặc toàn thường thì chuẩn hóa cả từ; tên hỗn hợp chỉ viết hoa chữ cái đầu mỗi từ
      const reset = allCaps || lowerOnly;
      if (KEEP.has(w.toUpperCase()) && (reset || w === w.toUpperCase())) return w.toUpperCase();
      if (/^\d+(TH|ST|ND|RD)$/i.test(w)) return w.toLowerCase();
      if (/\d/.test(w)) return w; // có số (GP01, X1, 2.0...) giữ nguyên
      const base = reset ? w.toLowerCase() : w;
      // viết hoa chữ cái đầu mỗi từ, kể cả sau dấu gạch ngang: trans-am -> Trans-Am
      return base.replace(/(^|[-/(])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
    })
    .join(' ')
    .replace(PHRASES, (m) => m.toUpperCase());
}