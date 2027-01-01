import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Bloom Together',
    short_name: 'Bloom Together',
    description: '培养良好习惯，高效管理时间，与伴侣一起成长',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#e8f3e4',
    theme_color: '#2e5e34',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
