import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  const host = request.headers.get('host')?.split(':')[0]?.toLowerCase();
  const adminDomain = process.env.ADMIN_DOMAIN?.toLowerCase();
  const shopDomain = process.env.SHOP_DOMAIN?.toLowerCase();
  const path = request.nextUrl.pathname;

  if (adminDomain && host === adminDomain && path === '/') {
    const url = request.nextUrl.clone();
    url.pathname = '/admin';
    return NextResponse.rewrite(url);
  }

  if (shopDomain && host === shopDomain && (path === '/admin' || path.startsWith('/admin/') || path === '/login')) {
    if (!adminDomain) return NextResponse.redirect(new URL('/', request.url));
    const url = request.nextUrl.clone();
    url.hostname = adminDomain;
    url.port = '';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
