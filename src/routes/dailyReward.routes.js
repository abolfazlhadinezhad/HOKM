const express = require('express');
const { getStatusHandler, claimHandler } = require('../controllers/dailyReward.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// GET /api/daily-reward/status - وضعیت جایزه‌ی امروز (نیازمند لاگین)
router.get('/status', requireAuth, getStatusHandler);

// POST /api/daily-reward/claim - دریافت جایزه‌ی امروز (نیازمند لاگین)
router.post('/claim', requireAuth, claimHandler);

module.exports = router;
