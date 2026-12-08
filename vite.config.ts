import { defineConfig } from 'vite'

const proxy = { '/online': { target: process.env.ROOM_PROXY_TARGET ?? 'ws://127.0.0.1:8787', ws: true } }

export default defineConfig({ base: './', server: { proxy }, preview: { proxy } })
