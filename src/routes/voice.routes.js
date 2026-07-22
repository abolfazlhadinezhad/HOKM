const express = require('express');
const { getIceServersHandler } = require('../controllers/voice.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

router.use(requireAuth);

// GET /api/voice/ice-servers - پیکربندی STUN/TURN برای برقراری اتصال WebRTC
router.get('/ice-servers', getIceServersHandler);

module.exports = router;
