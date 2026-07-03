const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);

// route های آینده از همینجا اضافه می‌شن:
// router.use('/users', userRoutes);      // فاز ۳/۹
// router.use('/games', gameRoutes);      // فاز ۴
// router.use('/shop', shopRoutes);       // فاز ۱۰
// router.use('/clans', clanRoutes);      // فاز ۱۱
// router.use('/friends', friendRoutes);  // فاز ۱۱

module.exports = router;