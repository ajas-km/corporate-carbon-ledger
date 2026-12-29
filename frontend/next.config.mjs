const hosted = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
const origin = process.env.API_INTERNAL_URL;
// Only forward browser sessions to the approved demo API.
if (hosted && origin !== 'https://carbon-ledger-api-mwwx.onrender.com') {
  throw new Error('Set API_INTERNAL_URL to the approved HTTPS Render origin without a path or trailing slash.');
}
const api = origin || 'http://127.0.0.1:5000';

export default {
  devIndicators: false,
  env: { HOSTED_DEMO: String(hosted) },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: api + '/api/v1/:path*' }];
  },
};
