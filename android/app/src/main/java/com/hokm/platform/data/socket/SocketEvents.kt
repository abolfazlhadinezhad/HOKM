package com.hokm.platform.data.socket

object SocketEvents {
    // Client → Server
    const val ROOM_CREATE = "room:create"
    const val ROOM_JOIN = "room:join"
    const val ROOM_LEAVE = "room:leave"
    const val ROOM_RECONNECT = "room:reconnect"
    const val ROOM_ADD_BOT = "room:add_bot"
    const val GAME_START = "game:start"
    const val GAME_CHOOSE_HOKM = "game:choose_hokm"
    const val GAME_PLAY_CARD = "game:play_card"
    const val MATCHMAKING_JOIN_QUEUE = "matchmaking:join_queue"
    const val MATCHMAKING_LEAVE_QUEUE = "matchmaking:leave_queue"
    const val MATCHMAKING_STATUS = "matchmaking:status"

    // فاز ۱۱ - اجتماعی و کلن (Client → Server)
    const val FRIEND_SEND_REQUEST = "friend:send_request"
    const val FRIEND_RESPOND_REQUEST = "friend:respond_request"
    const val ROOM_INVITE_FRIEND = "room:invite_friend"
    const val CHAT_DIRECT_SEND = "chat:direct_send"
    const val CHAT_CLAN_SEND = "chat:clan_send"
    const val CHAT_GAME_SEND = "chat:game_send"

    // فاز ۱۲ - ویس‌چت (Client → Server)
    const val VOICE_JOIN = "voice:join"
    const val VOICE_LEAVE = "voice:leave"
    const val VOICE_SIGNAL = "voice:signal"
    const val VOICE_MUTE = "voice:mute"
    const val VOICE_SPEAKING = "voice:speaking"

    // فاز ۱۵ - آموزش داخل‌برنامه‌ای (Client → Server)
    const val TUTORIAL_START = "tutorial:start"
    const val TUTORIAL_NEXT_STEP = "tutorial:next_step"
    const val TUTORIAL_CHOOSE_HOKM = "tutorial:choose_hokm"
    const val TUTORIAL_PLAY_CARD = "tutorial:play_card"
    const val TUTORIAL_EXIT = "tutorial:exit"

    // Server → Client
    const val ROOM_STATE = "room:state"
    const val GAME_STARTED = "game:started"
    const val GAME_HOKM_CHOSEN = "game:hokm_chosen"
    const val GAME_STATE = "game:state"
    const val GAME_CARD_PLAYED = "game:card_played"
    const val GAME_TRICK_RESULT = "game:trick_result"
    const val GAME_ROUND_OVER = "game:round_over"
    const val GAME_MATCH_OVER = "game:match_over"
    const val ROOM_CLOSED = "room:closed"
    const val MATCHMAKING_QUEUED = "matchmaking:queued"
    const val MATCHMAKING_LEFT_QUEUE = "matchmaking:left_queue"
    const val MATCHMAKING_MATCH_FOUND = "matchmaking:match_found"
    const val ERROR = "error"

    // فاز ۱۱ - اجتماعی و کلن (Server → Client)
    const val FRIEND_REQUEST_RECEIVED = "friend:request_received"
    const val FRIEND_REQUEST_ACCEPTED = "friend:request_accepted"
    const val FRIEND_REQUEST_DECLINED = "friend:request_declined"
    const val FRIEND_NEW_FRIEND = "friend:new_friend"
    const val ROOM_INVITE_RECEIVED = "room:invite_received"
    const val CHAT_DIRECT_MESSAGE = "chat:direct_message"
    const val CHAT_CLAN_MESSAGE = "chat:clan_message"
    const val CHAT_GAME_MESSAGE = "chat:game_message"

    // فاز ۱۲ - ویس‌چت (Server → Client)
    const val VOICE_WINDOW_OPEN = "voice:window_open"
    const val VOICE_WINDOW_CLOSED = "voice:window_closed"
    const val VOICE_PARTICIPANTS = "voice:participants"
    const val VOICE_PEER_JOINED = "voice:peer_joined"
    const val VOICE_PEER_LEFT = "voice:peer_left"
    const val VOICE_SIGNAL_RECEIVED = "voice:signal"
    const val VOICE_SPEAKING_RECEIVED = "voice:speaking"

    // فاز ۱۵ - آموزش داخل‌برنامه‌ای (Server → Client)
    const val TUTORIAL_STATE = "tutorial:state"
    const val TUTORIAL_CARD_PLAYED = "tutorial:card_played"

    // Connection
    const val CONNECT = "connect"
    const val DISCONNECT = "disconnect"
    const val CONNECT_ERROR = "connect_error"
}