// api/icon.js: endpoint Vercel per servire icon-192.png e icon-512.png come PNG binari
const { generatePng } = require('../build-icons.js');

const cache = {};

module.exports = function handler(req, res) {
  const size = req.query && req.query.size === '512' ? 512 : 192;

  if (!cache[size]) {
    cache[size] = generatePng(size);
  }

  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Content-Length', cache[size].length);
  res.status(200).send(cache[size]);
};
