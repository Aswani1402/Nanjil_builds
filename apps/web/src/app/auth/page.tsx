'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';

type UserRole = 'builder' | 'vendor' | 'admin';
type AuthMode = 'login' | 'register';

function AuthContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  // Initial state from query parameters if present
  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const initialRoleParam = searchParams.get('role');
  const initialRole: UserRole = (initialRoleParam === 'vendor' || initialRoleParam === 'admin') ? initialRoleParam : 'builder';

  const [role, setRole] = useState<UserRole>(initialRole);
  const [mode, setMode] = useState<AuthMode>(initialMode);

  // Form inputs
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Status & feedback
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Synchronize mode when role switches to admin
  useEffect(() => {
    if (role === 'admin' && mode === 'register') {
      setMode('login');
      setErrors({});
      setApiError(null);
    }
  }, [role, mode]);

  const validate = () => {
    const errs: Record<string, string> = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email.trim()) {
      errs.email = 'Email address is required';
    } else if (!emailRegex.test(email.trim())) {
      errs.email = 'Please enter a valid email address';
    }

    if (!password) {
      errs.password = 'Password is required';
    } else if (password.length < 8) {
      errs.password = 'Password must be at least 8 characters long';
    }

    if (mode === 'register') {
      if (!fullName.trim()) {
        errs.fullName = 'Full name is required';
      }

      if (role === 'admin') {
        errs.role = 'Admin registration is not permitted';
      }

      if (!confirmPassword) {
        errs.confirmPassword = 'Confirm your password';
      } else if (password !== confirmPassword) {
        errs.confirmPassword = 'Passwords do not match';
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setSuccessMsg(null);

    if (!validate()) {
      return;
    }

    setIsLoading(true);

    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

      if (mode === 'login') {
        // FastAPI OAuth2 password form data
        const formData = new URLSearchParams();
        formData.append('username', email.trim());
        formData.append('password', password);

        const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: formData.toString(),
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.detail || 'Login failed. Check your credentials.');
        }

        // Store auth tokens & user info
        localStorage.setItem('nb_token', data.access_token);
        localStorage.setItem('nb_user', JSON.stringify(data));

        setSuccessMsg(`Login successful! Redirecting...`);

        // Route to respective portal
        setTimeout(() => {
          if (data.role === 'admin') {
            router.push('/portal/admin');
          } else if (data.org_type === 'vendor') {
            router.push('/portal/vendor');
          } else {
            router.push('/portal/builder');
          }
        }, 800);

      } else {
        // Mode is Register (Builder or Vendor only)
        if (role === 'admin') {
          throw new Error('Admin registration is strictly prohibited.');
        }

        const payload = {
          email: email.trim(),
          password: password,
          full_name: fullName.trim(),
          org_type: role, // 'builder' or 'vendor'
        };

        const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.detail || 'Account registration failed.');
        }

        localStorage.setItem('nb_token', data.access_token);
        localStorage.setItem('nb_user', JSON.stringify(data));

        setSuccessMsg(`Account created successfully! Redirecting...`);

        setTimeout(() => {
          if (role === 'vendor') {
            router.push('/portal/vendor');
          } else {
            router.push('/portal/builder');
          }
        }, 800);
      }
    } catch (err: any) {
      setApiError(err.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black font-sans selection:bg-[#FF5500] selection:text-white py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-xl mx-auto">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-block">
            <span className="text-3xl sm:text-4xl font-black uppercase tracking-tight bg-[#FF5500] text-black px-4 py-1 border-4 border-black shadow-[4px_4px_0px_#000]">
              NANJILBUILDS
            </span>
          </Link>
          <p className="mt-3 text-sm font-bold uppercase tracking-wider text-black">
            Construction Procurement & Materials Platform
          </p>
        </div>

        {/* Neo-brutalist Main Card */}
        <div className="bg-white border-4 border-black shadow-[8px_8px_0px_#000] p-6 sm:p-10">
          
          {/* USER TYPE SELECTOR */}
          <div className="mb-8">
            <label className="block text-xs font-black uppercase tracking-widest text-black mb-3">
              SELECT USER TYPE
            </label>
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {(['builder', 'vendor', 'admin'] as UserRole[]).map((r) => {
                const isSelected = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRole(r);
                      setErrors({});
                      setApiError(null);
                    }}
                    className={`py-3 px-2 text-center font-black uppercase tracking-wide text-xs sm:text-sm border-3 border-black transition-all ${
                      isSelected
                        ? 'bg-[#FF5500] text-black shadow-[4px_4px_0px_#000] -translate-y-1'
                        : 'bg-white text-black hover:bg-black hover:text-white'
                    }`}
                  >
                    {r}
                  </button>
                );
              })}
            </div>
            {role === 'admin' && (
              <div className="mt-3 p-3 bg-white border-2 border-black text-xs font-bold uppercase tracking-wide">
                NOTICE: Admin accounts are strictly pre-provisioned. Public admin registration is disabled.
              </div>
            )}
          </div>

          {/* MODE TOGGLE: LOGIN / CREATE ACCOUNT */}
          <div className="flex border-3 border-black mb-8 bg-white">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrors({});
                setApiError(null);
              }}
              className={`flex-1 py-3 text-center font-black uppercase text-sm tracking-wider transition-colors ${
                mode === 'login'
                  ? 'bg-black text-white'
                  : 'bg-white text-black hover:bg-[#FF5500]'
              }`}
            >
              Sign In
            </button>
            
            {role !== 'admin' ? (
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrors({});
                  setApiError(null);
                }}
                className={`flex-1 py-3 text-center font-black uppercase text-sm tracking-wider border-l-3 border-black transition-colors ${
                  mode === 'register'
                    ? 'bg-black text-white'
                    : 'bg-white text-black hover:bg-[#FF5500]'
                }`}
              >
                Create Account
              </button>
            ) : (
              <div className="flex-1 py-3 text-center font-black uppercase text-xs tracking-wider border-l-3 border-black bg-white text-black opacity-50 cursor-not-allowed flex items-center justify-center">
                Registration Closed
              </div>
            )}
          </div>

          {/* STATUS NOTIFICATIONS */}
          {apiError && (
            <div className="mb-6 p-4 bg-white border-3 border-black shadow-[4px_4px_0px_#000] text-black font-black text-sm uppercase">
              <span className="bg-[#FF5500] text-white px-2 py-0.5 mr-2">ERROR</span>
              {apiError}
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-4 bg-white border-3 border-black shadow-[4px_4px_0px_#000] text-black font-black text-sm uppercase">
              <span className="bg-[#FF5500] text-black px-2 py-0.5 mr-2">SUCCESS</span>
              {successMsg}
            </div>
          )}

          {/* AUTHENTICATION FORM */}
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {/* FULL NAME (Registration only) */}
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-2">
                  Full Name <span className="text-[#FF5500]">*</span>
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Anand Murugan"
                  className="w-full bg-white border-3 border-black p-3 font-bold text-black placeholder:text-black/40 focus:outline-none focus:ring-0 focus:border-[#FF5500]"
                />
                {errors.fullName && (
                  <p className="mt-1 text-xs font-black uppercase text-black tracking-wide">
                    ⚠ {errors.fullName}
                  </p>
                )}
              </div>
            )}

            {/* EMAIL ADDRESS */}
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2">
                Email Address <span className="text-[#FF5500]">*</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full bg-white border-3 border-black p-3 font-bold text-black placeholder:text-black/40 focus:outline-none focus:ring-0 focus:border-[#FF5500]"
              />
              {errors.email && (
                <p className="mt-1 text-xs font-black uppercase text-black tracking-wide">
                  ⚠ {errors.email}
                </p>
              )}
            </div>

            {/* PASSWORD */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="block text-xs font-black uppercase tracking-wider">
                  Password <span className="text-[#FF5500]">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs font-black uppercase tracking-widest text-black hover:text-[#FF5500]"
                >
                  {showPassword ? '[HIDE]' : '[SHOW]'}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full bg-white border-3 border-black p-3 font-bold text-black placeholder:text-black/40 focus:outline-none focus:ring-0 focus:border-[#FF5500]"
              />
              {errors.password && (
                <p className="mt-1 text-xs font-black uppercase text-black tracking-wide">
                  ⚠ {errors.password}
                </p>
              )}
            </div>

            {/* CONFIRM PASSWORD (Registration only) */}
            {mode === 'register' && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-xs font-black uppercase tracking-wider">
                    Confirm Password <span className="text-[#FF5500]">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="text-xs font-black uppercase tracking-widest text-black hover:text-[#FF5500]"
                  >
                    {showConfirmPassword ? '[HIDE]' : '[SHOW]'}
                  </button>
                </div>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat your password"
                  className="w-full bg-white border-3 border-black p-3 font-bold text-black placeholder:text-black/40 focus:outline-none focus:ring-0 focus:border-[#FF5500]"
                />
                {errors.confirmPassword && (
                  <p className="mt-1 text-xs font-black uppercase text-black tracking-wide">
                    ⚠ {errors.confirmPassword}
                  </p>
                )}
              </div>
            )}

            {/* ACCOUNT TYPE BADGE (Registration only) */}
            {mode === 'register' && (
              <div className="p-3 bg-white border-2 border-black flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider">
                  Registering as:
                </span>
                <span className="text-xs font-black uppercase px-2 py-1 bg-[#FF5500] text-black border-2 border-black">
                  {role} Account
                </span>
              </div>
            )}

            {/* SUBMIT BUTTON */}
            <button
              type="submit"
              disabled={isLoading}
              className={`w-full py-4 text-center font-black uppercase tracking-widest text-base sm:text-lg border-4 border-black transition-all ${
                isLoading
                  ? 'bg-black text-white cursor-wait'
                  : 'bg-[#FF5500] text-black shadow-[6px_6px_0px_#000] hover:translate-x-1 hover:translate-y-1 hover:shadow-[3px_3px_0px_#000] active:translate-x-1.5 active:translate-y-1.5 active:shadow-none'
              }`}
            >
              {isLoading
                ? 'Processing...'
                : mode === 'login'
                ? `Sign In as ${role.toUpperCase()}`
                : `Create ${role.toUpperCase()} Account`}
            </button>
          </form>

          {/* BOTTOM NAVIGATION FOOTER */}
          <div className="mt-8 pt-6 border-t-3 border-black text-center">
            {mode === 'login' ? (
              role !== 'admin' ? (
                <p className="text-xs sm:text-sm font-black uppercase">
                  Don't have a {role} account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setErrors({});
                      setApiError(null);
                    }}
                    className="text-[#FF5500] underline hover:text-black ml-1"
                  >
                    Create Account
                  </button>
                </p>
              ) : (
                <p className="text-xs font-bold uppercase text-black/70">
                  Lost admin credentials? Contact system support.
                </p>
              )
            ) : (
              <p className="text-xs sm:text-sm font-black uppercase">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrors({});
                    setApiError(null);
                  }}
                  className="text-[#FF5500] underline hover:text-black ml-1"
                >
                  Sign In
                </button>
              </p>
            )}
          </div>
        </div>

        {/* SECURITY FOOTNOTE */}
        <div className="mt-8 text-center text-xs font-bold uppercase text-black">
          Strict Neo-Brutalist Architecture &bull; NanjilBuilds.in &bull; Kanyakumari District
        </div>
      </div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white flex items-center justify-center p-6">
          <div className="border-4 border-black p-6 bg-white shadow-[6px_6px_0px_#000] font-black uppercase tracking-wider">
            Loading Authentication...
          </div>
        </div>
      }
    >
      <AuthContent />
    </Suspense>
  );
}
