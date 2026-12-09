'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function RegisterRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const role = searchParams.get('role');
    const target = (role && role !== 'admin') ? `/auth?mode=register&role=${role}` : `/auth?mode=register`;
    router.replace(target);
  }, [router, searchParams]);

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6">
      <div className="border-4 border-[#2C2624] p-6 bg-white shadow-[4px_4px_0px_#2C2624] font-black uppercase tracking-wider text-[#2C2624]">
        Loading Create Account...
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterRedirectContent />
    </Suspense>
  );
}
