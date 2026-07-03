const express = require('express');
const { healthCheck } = require('../controllers/health.controller');

const router = express.Router();

// GET /api/health - بررسی سلامت سرور، دیتابیس، و Redis
router.get('/', healthCheck);

module.exports = router;
