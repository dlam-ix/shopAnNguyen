// Chuẩn hóa cách viết tên sản phẩm cho đồng nhất, ví dụ:
//   "METAL BUILD JUSTICE GUNDAM" -> "Metal Build Justice Gundam"
//   "hg Tieren Space Commander Typ" -> "HG Tieren Space Commander Typ"
// Chỉ sửa cột name (không đổi link/slug). Mặc định chỉ XEM TRƯỚC, thêm --yes để sửa thật.
//
//   node --env-file=.env.local fix-product-names.mjs          (xem trước)
//   node --env-file=.env.local fix-product-names.mjs --yes    (sửa thật)
import { createClient } from '@supabase/supabase-js';

const KEEP = new Set(['HG', 'MG', 'RG', 'PG', 'SD', 'RD', 'MB', 'EG', 'FM', 'GM', 'RX', 'MS', 'ZZ', 'XXX', 'OO', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'GP', 'AGE', 'SEED', 'UC', 'NT', 'ASW', 'G']);
const GRADES = new Set(['HG', 'MG', 'RG', 'PG', 'SD', 'RD', 'MB', 'EG', 'FM']);

// Các cụm luôn viết HOA toàn bộ, viết kiểu nào cũng được
const PHRASES = /\b(metal build|robot spirits?)\b/gi;

export function fixName(raw) {
  let name = raw.replace(/\s+/g, ' ').trim();
  const letters = name.replace(/[^A-Za-z]/g, '');
  const upper = letters.replace(/[^A-Z]/g, '');
  const allCaps = letters.length >= 4 && upper.length / letters.length >= 0.8;
  // Gõ toàn chữ thường (hoặc chỉ hoa mỗi chữ đầu), ví dụ "Rg astray red dragon"
  const lowerOnly = letters.length >= 4 && upper.length <= 1;

  const words = name.split(' ').map((w, i) => {
    // Từ đầu là dòng kit (hg, Hg, HG...) thì luôn viết HOA
    // Mã dòng kit (hg, mg, rg, pg, rd, mb...) luôn viết HOA, đứng ở đâu trong tên cũng vậy
    if (GRADES.has(w.toUpperCase())) return w.toUpperCase();
    if (!allCaps && !lowerOnly) return w; // tên đã viết hỗn hợp thì giữ nguyên
    if (KEEP.has(lowerOnly ? w.toUpperCase() : w)) return w.toUpperCase();
    if (/^\d+(TH|ST|ND|RD)$/.test(w)) return w.toLowerCase();
    if (/\d/.test(w)) return w; // có số (GP01, X1, 2.0...) giữ nguyên
    // viết hoa chữ cái đầu mỗi cụm, kể cả sau dấu gạch ngang: TRANS-AM -> Trans-Am
    return w.toLowerCase().replace(/(^|[-/(])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  });
  return words.join(' ').replace(PHRASES, (m) => m.toUpperCase());
}

if (process.argv[1] && process.argv[1].endsWith('fix-product-names.mjs')) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.error('Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env.local.'); process.exit(1); }
  if (/^sb_publishable_/.test(key)) { console.error('SUPABASE_SERVICE_ROLE_KEY phải là Secret key (sb_secret_...).'); process.exit(1); }
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const YES = process.argv.includes('--yes');

  const { data, error } = await sb.from('products').select('id,name');
  if (error) { console.error(error.message); process.exit(1); }
  const changes = data.map((p) => ({ ...p, next: fixName(p.name) })).filter((p) => p.next !== p.name);
  console.log(`Tổng ${data.length} sản phẩm, cần sửa tên: ${changes.length}\n`);
  for (const c of changes) console.log(`  ${c.name}\n  -> ${c.next}\n`);
  if (!changes.length) process.exit(0);
  if (!YES) { console.log('Chưa sửa gì. Xem kỹ danh sách trên, ổn thì chạy lại với --yes.'); process.exit(0); }

  let ok = 0;
  for (const c of changes) {
    const r = await sb.from('products').update({ name: c.next }).eq('id', c.id).select('id');
    if (r.error || !r.data?.length) console.error('Lỗi sản phẩm:', c.name, r.error?.message ?? '(không ghi được, kiểm tra Secret key)');
    else ok++;
  }
  console.log(`Đã sửa ${ok}/${changes.length} tên.`);
}
