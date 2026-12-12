'use client';

import dynamic from 'next/dynamic';

// Subscribing to Firebase only needs a browser. Keeping its code behind this
// boundary lets the server-rendered page paint before account setup finishes.
export default dynamic(() => import('./ReferralConfirmation'), { ssr: false });
