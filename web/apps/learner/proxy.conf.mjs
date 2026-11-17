// Dev-server proxy: forwards /api to the gateway.
// Under Aspire the gateway address arrives as services__gateway__http__0;
// when the app is started on its own it falls back to the gateway's default port.
const target =
  process.env['services__gateway__http__0'] ??
  process.env['services__gateway__https__0'] ??
  'http://localhost:5100';

export default {
  '/api': { target, secure: false, changeOrigin: true },
};
