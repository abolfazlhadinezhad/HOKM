const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const routes = require('./routes');
const { errorHandler, notFoundHandler } = require('./middlewares/errorHandler');

function createApp() {
  const app = express();

  // امنیت پایه‌ی HTTP headers
  app.use(helmet());

  // CORS - فعلاً باز، بعداً محدود به دامنه‌ی اپ می‌شه
  app.use(cors());

  // پارس کردن JSON body
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // لاگ درخواست‌ها در محیط توسعه
  if (process.env.NODE_ENV !== 'production') {
    app.use(morgan('dev'));
  }

  // همه‌ی API route ها زیر /api
  app.use('/api', routes);

  // مسیر ریشه - برای تست سریع که سرور بالاست
  app.get('/', (req, res) => {
    res.json({ message: 'سرور پلتفرم حکم در حال اجراست 🃏' });
  });

  // 404 برای مسیرهای ناشناخته
  app.use(notFoundHandler);

  // مدیریت خطای مرکزی - باید آخرین middleware باشه
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
