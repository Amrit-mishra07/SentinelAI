'use client';

import React from 'react';
import Link from 'next/link';
import { RegisterForm } from './RegisterForm';
import { AuthShowcase } from '../AuthShowcase';

export const RegisterPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-sentinel-base flex">
      <AuthShowcase />

      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12">
        <div className="w-full max-w-[380px]">
          <div className="mb-8">
            <h2 className="text-[22px] font-semibold text-sentinel-text-primary tracking-tight">
              Create your account
            </h2>
            <p className="text-[13px] text-sentinel-text-secondary mt-1.5">
              Get started with SentinelAI. Sign up below.
            </p>
          </div>

          <RegisterForm />

          <p className="mt-8 text-center text-[13px] text-sentinel-text-secondary">
            Already have an account?{' '}
            <Link href="/login" className="text-sentinel-accent hover:underline font-medium">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
