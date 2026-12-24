// Mongoose and MongoDB errors carry no HTTP status, so they are mapped here.
function describe(err) {
  if (err.name === 'CastError') return { status: 400, message: 'Invalid id' };
  if (err.name === 'ValidationError') return { status: 400, message: err.message };
  if (err.code === 11000) return { status: 409, message: 'Duplicate value' };

  const status = err.status || err.statusCode || 500;
  return { status, message: status >= 500 ? 'Internal server error' : err.message };
}

// Central error handler. Express recognises it by its four parameters.
function errorHandler(err, req, res, _next) {
  const { status, message } = describe(err);

  if (status >= 500) {
    console.error(err);
  }

  res.status(status).json({ message });
}

module.exports = errorHandler;
