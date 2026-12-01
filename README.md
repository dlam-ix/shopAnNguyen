# GUNPLA HUB — starter project

Starter implementation for a Gunpla/model-kit store. Phase 1–2 includes a public storefront, Supabase authentication for admin, admin dashboard, product creation/deletion, image upload, tag management, database schema and RLS policies.

## Requirements
- Node.js 20.9+
- npm
- Supabase project

## 1. Install
```bash
npm install
```

## 2. Configure Supabase
1. Create a project at https://supabase.com.
2. Open SQL Editor and run `supabase/schema.sql`.
3. Open Project Settings → API and copy Project URL and anon/public key.
4. Copy `.env.example` to `.env.local`, then fill the two values.

## 3. Create first admin
1. In Supabase → Authentication → Users, create an account with email/password.
2. Copy that user's UUID.
3. Run this SQL (replace the UUID):
```sql
insert into public.profiles(id, full_name, role)
values ('YOUR-AUTH-USER-UUID', 'Store Admin', 'admin')
on conflict (id) do update set role='admin';
```

## 4. Run locally
```bash
npm run dev
```
- Storefront: http://localhost:3000
- Admin login: http://localhost:3000/login
- Admin dashboard: http://localhost:3000/admin

## 5. Configure two domains later
Both hostnames can point to the same deployment initially; add host-based routing and domain redirects before production. For now, `/` is the storefront and `/admin` is the protected admin area. Suggested domains: `shop.yourdomain.com` and `admin.yourdomain.com`.

## Current scope
- Admin login using Supabase Auth.
- Admin role check using `profiles.role` and RLS.
- Create and delete products.
- Set price, sale price, stock, description and main image.
- Create and delete tags; attach multiple tags to a product.
- Public product listing.

## Not yet implemented
- Product editing UI, product search/filter UI, product detail pages.
- Categories UI, order management, customer accounts and guest checkout.
- Payment provider integration (COD, bank transfer reconciliation, online gateway).
- Host-based routing for the two separate domains.

## Production security notes
- Never put a Supabase service-role key in browser code or `NEXT_PUBLIC_*` variables.
- Configure Supabase Auth redirect URLs for your production domains.
- Test RLS using a non-admin account before launch.
- Payment integrations must verify signed callbacks/webhooks server-side; never trust a success redirect from the browser.

### Separate shop/admin hostnames
Set `SHOP_DOMAIN` and `ADMIN_DOMAIN` in the deployment environment. Point both DNS records to the same Next.js deployment. Requests to `/` on the admin hostname rewrite to `/admin`; `/admin` and `/login` requested on the shop hostname redirect to the admin hostname. Replace the example domains with your real domains.
