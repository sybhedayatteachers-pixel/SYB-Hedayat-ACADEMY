import { handleZoomWebhook } from '../zoom.js';

// Zoom event subscription endpoint: https://<your-domain>/api/zoom/webhook
export const onRequestPost = ({ request, env }) => handleZoomWebhook(request, env);
