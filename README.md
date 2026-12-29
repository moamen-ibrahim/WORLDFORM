# WORLDFORM

One word, an entire universe. Type a world name and the site generates a 3D planet with its own biome, atmosphere and World ID, which you can orbit, regenerate, save as an image, or share as a link.

**Live:** https://worldform.vercel.app/

## How it works

- The world name is hashed into a seed, so the same name always produces the same world.
- Biome, atmosphere and World ID are derived from that seed.
- The share link carries the world data in the URL, so a world can be rebuilt without a database.

## Tech

- Three.js for the 3D scene, planets, atmosphere layers and particles
- HTML5 Canvas for the intro starfield, cosmic warp and procedural surface textures
- HTML5, CSS3 and modern JavaScript (ES modules, dynamic imports)
- Vite for development and build, deployed on Vercel

## Performance

- Three.js is loaded on demand with a dynamic import
- Quality scales to the device, and the scene pauses when it is off screen
- Respects reduced-motion settings

## Run locally

```bash
npm install
npm run dev
```
