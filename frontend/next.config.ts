import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  turbopack: {
    // Pin the root to frontend/ so the stray root lockfile isn't picked up
    root: path.resolve(__dirname),
  },
  images: {
    remotePatterns: [
      {
        // Cloudinary (used by media-service)
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
      {
        // Allow any https image source for avatars
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;
