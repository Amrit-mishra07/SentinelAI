'use client';

import React from 'react';
import Link from 'next/link';
import { LoginForm } from './LoginForm';
import { AuthShowcase } from '../AuthShowcase';

export const LoginPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-sentinel-base flex">
      <AuthShowcase />

      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12">
        <div className="w-full max-w-[380px]">
          <div className="mb-8">
            <h2 className="text-[22px] font-semibold text-sentinel-text-primary tracking-tight">
              Sign in to SentinelAI
            </h2>
            <p className="text-[13px] text-sentinel-text-secondary mt-1.5">
              Welcome back. Enter your credentials to access the dashboard.
            </p>
          </div>

          <LoginForm />

          <p className="mt-8 text-center text-[13px] text-sentinel-text-secondary">
            Don&apos;t have an account?{' '}
            <Link href="/register" className="text-sentinel-accent hover:underline font-medium">
              Register
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
