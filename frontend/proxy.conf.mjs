export default {
  '/api/**': { target: process.env.API_ORIGIN || 'http://127.0.0.1:3000' },
};
