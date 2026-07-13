const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const rankRoutes = require('./rank.routes');
const walletRoutes = require('./wallet.routes');
const dailyRewardRoutes = require('./dailyReward.routes');
const shopRoutes = require('./shop.routes');
const paymentRoutes = require('./payment.routes');
const friendRoutes = require('./friend.routes');
const clanRoutes = require('./clan.routes');
const chatRoutes = require('./chat.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/rank', rankRoutes);
router.use('/wallet', walletRoutes); // فاز ۱۰
router.use('/daily-reward', dailyRewardRoutes); // فاز ۱۰
router.use('/shop', shopRoutes); // فاز ۱۰
router.use('/payment', paymentRoutes); // فاز ۱۰
router.use('/friends', friendRoutes); // فاز ۱۱
router.use('/clans', clanRoutes); // فاز ۱۱
router.use('/chat', chatRoutes); // فاز ۱۱

// route های آینده از همینجا اضافه می‌شن:
// router.use('/voice', voiceRoutes);      // فاز ۱۲

module.exports = router;