'use client';
import React, { useState } from 'react';
import { Printer } from 'lucide-react';

export default function BrandLogo({ className = 'w-9 h-9', iconClassName = 'w-5 h-5' }: { className?: string; iconClassName?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={`text-white rounded-xl flex items-center justify-center bg-gradient-to-br from-[#0068B7] to-[#0A3665] ${className}`}>
        <Printer className={iconClassName} />
      </div>
    );
  }
  return (
    <img
      src="/logo-modduland.png?v=4"
      alt="Logo MODULLAND"
      className={`${className} rounded-xl object-contain bg-white p-0.5 border border-[#E2E8F0]`}
      onError={() => setFailed(true)}
    />
  );
}
