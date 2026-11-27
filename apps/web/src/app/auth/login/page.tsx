'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function LoginRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const role = searchParams.get('role');
    const target = role ? `/auth?mode=login&role=${role}` : `/auth?mode=login`;
    router.replace(target);
  }, [router, searchParams]);

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6">
      <div className="border-4 border-black p-6 bg-white shadow-[6px_6px_0px_#000] font-black uppercase tracking-wider text-black">
        Loading Sign In...
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginRedirectContent />
    </Suspense>
  );
}
