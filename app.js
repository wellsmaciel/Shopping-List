var express = require('express');
var path = require('path');
var logger = require('morgan');
const cors = require('cors');

const lists = require('./routes/lists');
const { UNITS } = require('./lib/units');
const { version } = require('./package.json');

var app = express();

function carriesListKey(req) {
  return /^(?:https?:\/\/[^/]+)?\/(?:api\/lists|l)(?:[/?]|$)/i.test(req.originalUrl);
}

app.use('/api/lists', function (req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(cors());

if (process.env.NODE_ENV !== 'test') {
  app.use(logger('dev', { skip: carriesListKey }));
}
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Let the page handle invalid List Keys, including paths Express cannot decode.
app.get(/^\/l\/[^/]+\/?$/i, function (req, res) {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.sendFile('index.html', { root: path.join(__dirname, 'public') });
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/version', function (req, res) {
  res.status(200).json({ version });
});

app.get('/api/units', function (req, res) {
  res.status(200).json(UNITS);
});

app.use('/api/lists', lists);

// Unknown /api routes
app.use('/api', function (req, res) {
  res.status(404).json({ error: 'Route not found', code: 'not_found' });
});

// The single JSON error handler
app.use(function (err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body', code: 'invalid_json' });
  }

  console.error(carriesListKey(req) ? 'Shopping List request failed' : err);
  res.status(err.status || 500).json({ error: 'Internal server error', code: 'server_error' });
});

module.exports = app;
