import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
var proxyConfig = {
    "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
    },
    "/ws": {
        target: "ws://127.0.0.1:8000",
        ws: true,
        changeOrigin: false,
    },
};
// Bind dev & preview servers to 0.0.0.0 and proxy /api and /ws to the FastAPI
// backend so phones/laptops on the same LAN use a single same-origin port
// with zero CORS errors (Milestone M3 - LAN host and join flow).
export default defineConfig({
    plugins: [react()],
    server: {
        host: "0.0.0.0",
        port: 5173,
        proxy: proxyConfig,
    },
    preview: {
        host: "0.0.0.0",
        port: 5173,
        proxy: proxyConfig,
    },
});
