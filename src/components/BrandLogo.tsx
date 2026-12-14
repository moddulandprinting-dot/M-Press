'use client';
import React, { useState } from 'react';
import { Printer } from 'lucide-react';

export default function BrandLogo({ className = 'w-9 h-9', iconClassName = 'w-5 h-5' }: { className?: string; iconClassName?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={`bg-emerald-500 text-slate-950 rounded-lg flex items-center justify-center ${className}`}>
        <Printer className={iconClassName} />
      </div>
    );
  }
  return (
    <img
      src="/logo-modduland.png"
      alt="Logo MODDULAND"
      className={`${className} rounded-lg object-contain bg-white p-0.5`}
      onError={() => setFailed(true)}
    />
  );
}
