const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const rankRoutes = require('./rank.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/rank', rankRoutes);

// route های آینده از همینجا اضافه می‌شن:
// router.use('/shop', shopRoutes);       // فاز ۱۰
// router.use('/clans', clanRoutes);      // فاز ۱۱
// router.use('/friends', friendRoutes);  // فاز ۱۱

module.exports = router;