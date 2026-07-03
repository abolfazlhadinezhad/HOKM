/**
 * میان‌افزار مدیریت خطای مرکزی - باید آخرین middleware تو app.js باشه
 */
function errorHandler(err, req, res, next) {
  console.error('❌ خطا:', err);

  const statusCode = err.statusCode || 500;
  const message = err.message || 'خطای داخلی سرور';

  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

/**
 * برای route هایی که وجود ندارن (404)
 */
function notFoundHandler(req, res) {
  res.status(404).json({ error: 'مسیر مورد نظر پیدا نشد' });
}

module.exports = { errorHandler, notFoundHandler };
