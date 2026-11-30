/**
 * Em desenvolvimento local, a API roda na porta 3000 da mesma máquina.
 * Usar o hostname atual permite acessar de outro dispositivo na LAN
 * (ex.: http://192.168.0.10:4200 → API em http://192.168.0.10:3000).
 *
 * No desktop Tauri o NestJS serve a UI e a API na mesma origem (porta 9780),
 * então a base é relativa. O `ng serve` (4200) continua apontando para 3000.
 */
const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
const isDevServer = typeof window !== 'undefined' && window.location.port === '4200';

export const API_BASE_URL = isDevServer ? `http://${host}:3000/api` : '/api';
