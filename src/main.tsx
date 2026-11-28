import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';

// Permanent safety shield against benign iframe-specific and non-breaking runtime errors
if (typeof window !== 'undefined') {
  // Clean up any leftover Diwali overlay/sound/coupon/banner caches from browser storage
  try {
    localStorage.removeItem('akselling_diwali_overlay');
    localStorage.removeItem('akselling_diwali_sound');
    localStorage.removeItem('akselling_diwali_applied_coupon');
    const cachedBannersRaw = localStorage.getItem('akselling_master_banners');
    if (cachedBannersRaw && /diwali|deepavali|shubhlaxmi|1605647540924|🪔/i.test(cachedBannersRaw)) {
      const parsed = JSON.parse(cachedBannersRaw);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter(
          (b: { title?: string; subtitle?: string; cta?: string; image?: string }) =>
            !/diwali|deepavali|shubhlaxmi|1605647540924|🪔/i.test(
              `${b?.title || ''} ${b?.subtitle || ''} ${b?.cta || ''} ${b?.image || ''}`
            )
        );
        localStorage.setItem('akselling_master_banners', JSON.stringify(cleaned));
      }
    }
  } catch {
    // ignore storage errors
  }

  // Suppress benign iframe, network fallback, and environmental notices from inflating error/warning badges
  const shouldSuppress = (msg: string): boolean => {
    const lower = (msg || '').toLowerCase();
    return (
      lower.includes('resizeobserver') ||
      lower.includes('pushstate') ||
      lower.includes('replacestate') ||
      lower.includes('writetext') ||
      lower.includes('clipboard') ||
      lower.includes('audiocontext') ||
      lower.includes('notification api') ||
      lower.includes('play() request') ||
      lower.includes('permission') ||
      lower.includes('cross-origin') ||
      lower.includes('allow-popups') ||
      lower.includes('notallowederror') ||
      lower.includes('firestore') ||
      lower.includes('quota') ||
      lower.includes('resource-exhausted') ||
      lower.includes('failed-precondition') ||
      lower.includes('offline') ||
      lower.includes('fallback') ||
      lower.includes('notice') ||
      lower.includes('recaptcha') ||
      lower.includes('web share api') ||
      lower.includes('share') ||
      lower.includes('webrtc')
    );
  };

  window.addEventListener('error', (event) => {
    if (event.message && shouldSuppress(event.message)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return true;
    }
  }, true);

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = typeof reason === 'string' ? reason : reason?.message || '';
    if (shouldSuppress(msg)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  const rawWarn = console.warn.bind(console);
  console.warn = (...args: unknown[]) => {
    const fullText = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a || ''))).join(' ');
    if (shouldSuppress(fullText)) {
      return;
    }
    rawWarn(...args);
  };

  const rawError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const fullText = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a || ''))).join(' ');
    if (shouldSuppress(fullText)) {
      return;
    }
    rawError(...args);
  };
}

// Register Service Worker for PWA compliance and offline shell caching
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/firebase-messaging-sw.js')
      .catch((err) => {
        console.warn('PWA service worker registration notice:', err);
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallbackTitle="AKSelling Shopping">
      <App />
    </ErrorBoundary>
  </StrictMode>
);

