// کنترلر endpoint های دوستی - فاز ۱۱

const friendService = require('../services/friend.service');

/**
 * GET /api/friends/search?q=&limit=
 * جست‌وجوی کاربر بر اساس username - برای پیدا کردن userId واقعی طرف مقابل.
 */
async function searchUsersHandler(req, res, next) {
  try {
    const { q, limit } = req.query;
    const users = await friendService.searchUsers({
      query: q,
      currentUserId: req.user.id,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    return res.status(200).json({ users });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/friends/requests
 * body: { receiverId }
 */
async function sendFriendRequestHandler(req, res, next) {
  try {
    const { receiverId } = req.body || {};
    if (!receiverId) {
      return res.status(400).json({ error: 'receiverId الزامیه' });
    }
    const result = await friendService.sendFriendRequest({ senderId: req.user.id, receiverId });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/friends/requests/:requestId/accept
 */
async function acceptFriendRequestHandler(req, res, next) {
  try {
    const result = await friendService.respondToFriendRequest({
      requestId: req.params.requestId,
      receiverId: req.user.id,
      accept: true,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/friends/requests/:requestId/decline
 */
async function declineFriendRequestHandler(req, res, next) {
  try {
    const result = await friendService.respondToFriendRequest({
      requestId: req.params.requestId,
      receiverId: req.user.id,
      accept: false,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/friends/requests/:requestId
 * لغو یک درخواست ارسالی که هنوز پاسخ داده نشده.
 */
async function cancelFriendRequestHandler(req, res, next) {
  try {
    await friendService.cancelFriendRequest({ requestId: req.params.requestId, senderId: req.user.id });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/friends/requests/incoming
 */
async function listIncomingRequestsHandler(req, res, next) {
  try {
    const requests = await friendService.listIncomingRequests({ userId: req.user.id });
    return res.status(200).json({ requests });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/friends/requests/outgoing
 */
async function listOutgoingRequestsHandler(req, res, next) {
  try {
    const requests = await friendService.listOutgoingRequests({ userId: req.user.id });
    return res.status(200).json({ requests });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/friends
 */
async function listFriendsHandler(req, res, next) {
  try {
    const friends = await friendService.listFriends({ userId: req.user.id });
    return res.status(200).json({ friends });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/friends/:friendUserId
 */
async function removeFriendHandler(req, res, next) {
  try {
    await friendService.removeFriend({ userId: req.user.id, friendUserId: req.params.friendUserId });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/friends/block
 * body: { userId }
 */
async function blockUserHandler(req, res, next) {
  try {
    const { userId } = req.body || {};
    if (!userId) {
      return res.status(400).json({ error: 'userId الزامیه' });
    }
    await friendService.blockUser({ blockerId: req.user.id, blockedUserId: userId });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  searchUsersHandler,
  sendFriendRequestHandler,
  acceptFriendRequestHandler,
  declineFriendRequestHandler,
  cancelFriendRequestHandler,
  listIncomingRequestsHandler,
  listOutgoingRequestsHandler,
  listFriendsHandler,
  removeFriendHandler,
  blockUserHandler,
};
