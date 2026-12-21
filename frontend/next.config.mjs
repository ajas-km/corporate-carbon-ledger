const api = process.env.API_INTERNAL_URL || 'http://127.0.0.1:5000';

export default {
  devIndicators: false,
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: api + '/api/v1/:path*' }];
  },
};
