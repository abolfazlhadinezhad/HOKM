package com.hokm.platform.voice

import android.content.Context
import android.util.Log
import com.hokm.platform.data.socket.SocketManager
import com.hokm.platform.data.socket.VoiceJoinResult
import com.hokm.platform.domain.VoiceIceServer
import com.hokm.platform.domain.VoiceSignalPayload
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription

/**
 * مدیریت لایه‌ی WebRTC ویس‌چت - فاز ۱۲.
 *
 * معماری: mesh کامل (P2P مستقیم بین هر جفت بازیکن)، چون هر room حداکثر ۴نفره‌ست
 * (حداکثر ۶ اتصال هم‌زمان). سرور فقط signaling رو رله می‌کنه (نگاه کن به
 * SocketManager.voiceSignal/voiceSignalReceived) - خودِ صدا هرگز از سرور اصلی
 * رد نمی‌شه.
 *
 * این کلاس یک `PeerConnection` جدا به‌ازای هر userId دیگه‌ی داخل کانال ویس نگه
 * می‌داره (کلید Map = userId). مسئولیت‌هاش:
 *   ۱. گرفتن میکروفون محلی (audio-only - این اپ ویدیو نداره)
 *   ۲. ساخت/بستن PeerConnection برای هر peer، بر اساس voice:peer_joined/peer_left
 *   ۳. رد و بدل SDP offer/answer و ICE candidate از طریق SocketManager.voiceSignal
 *   ۴. mute/unmute میکروفون محلی
 *
 * Thread-safety: همه‌ی متدهای public باید از UI thread (Main) صدا زده بشن -
 * لایه‌ی WebRTC خودش thread-safe نیست، و SocketManager هم روی Main کار می‌کنه.
 * ViewModel این کلاس رو از یک viewModelScope (که پیش‌فرض روی Main اجرا می‌شه)
 * صدا می‌زنه، پس نیازی به synchronization اضافه نیست.
 */
class VoiceChatManager(
    private val context: Context,
    private val socketManager: SocketManager,
) {
    private var peerConnectionFactory: PeerConnectionFactory? = null
    private var eglBase: EglBase? = null
    private var audioSource: AudioSource? = null
    private var localAudioTrack: AudioTrack? = null

    // userId -> PeerConnection (یکی به‌ازای هر بازیکن دیگه‌ی داخل کانال ویس)
    private val peerConnections = mutableMapOf<String, PeerConnection>()

    private val _isMicMuted = MutableStateFlow(false)
    val isMicMuted: StateFlow<Boolean> = _isMicMuted.asStateFlow()

    private var isInitialized = false
    private var iceServers: List<PeerConnection.IceServer> = emptyList()

    /**
     * WebRTC رو راه‌اندازی می‌کنه (فقط یک‌بار لازمه، در طول عمر اپ) - باید قبل
     * از هر join دیگه‌ای صدا زده بشه. تمام کار سنگین (فراخوانی JNI کتابخانه‌ی
     * بومی WebRTC) رو انجام می‌ده، پس بهتره زودتر (مثلاً موقع باز شدن
     * RoomScreen/GameScreen) صدا زده بشه، نه دقیقاً لحظه‌ی زدن دکمه‌ی میکروفون.
     */
    fun initializeIfNeeded() {
        if (isInitialized) return
        isInitialized = true

        val eglBaseInstance = EglBase.create()
        eglBase = eglBaseInstance

        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(context.applicationContext)
                .createInitializationOptions(),
        )

        peerConnectionFactory = PeerConnectionFactory.builder()
            .setVideoEncoderFactory(DefaultVideoEncoderFactory(eglBaseInstance.eglBaseContext, true, true))
            .setVideoDecoderFactory(DefaultVideoDecoderFactory(eglBaseInstance.eglBaseContext))
            .createPeerConnectionFactory()
    }

    /**
     * کانال ویس رو با نتیجه‌ی SocketManager.voiceJoin() فعال می‌کنه: میکروفون
     * محلی رو می‌گیره. باید قبل از connectToExistingParticipants صدا زده بشه
     * (چون هر PeerConnection تازه، همون لحظه‌ی ساخت باید track محلی رو اضافه کنه).
     */
    fun startLocalAudio() {
        initializeIfNeeded()
        if (localAudioTrack != null) return // از قبل فعاله

        val factory = peerConnectionFactory ?: return
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("googAutoGainControl", "true"))
        }
        val source = factory.createAudioSource(constraints)
        audioSource = source
        localAudioTrack = factory.createAudioTrack(LOCAL_AUDIO_TRACK_ID, source).apply {
            setEnabled(!_isMicMuted.value)
        }
    }

    /** با نتیجه‌ی voiceJoin سرور، برای هر عضو موجود یک اتصال با offer می‌سازه (initiator خودمونیم چون تازه‌واردیم). */
    fun connectToExistingParticipants(joinResult: VoiceJoinResult) {
        iceServers = joinResult.iceServers.toWebRtcIceServers()
        joinResult.existingParticipants.forEach { participant ->
            createPeerConnectionAndOffer(participant.userId)
        }
    }

    /** یک peer جدید به کانال پیوست (voice:peer_joined) - منتظر offer از خودش می‌مونیم، خودمون offer نمی‌سازیم. */
    fun onPeerJoined(userId: String) {
        // عمداً کاری نمی‌کنیم: طبق قرارداد signaling (نگاه کن به phase12-voice-api.md)،
        // initiator همیشه کسی‌ست که تازه voice:join زده - یعنی این عضو جدید،
        // خودش برای ما (که از قبل عضو بودیم) offer می‌فرسته و ما در
        // onSignalReceived بهش answer می‌دیم. اگه اینجا هم offer بسازیم، race
        // دوطرفه (glare) پیش میاد.
        Log.d(TAG, "Peer joined (waiting for their offer): $userId")
    }

    /** یک peer از کانال خارج شد (voice:peer_left) - اتصال مربوطه رو می‌بندیم. */
    fun onPeerLeft(userId: String) {
        peerConnections.remove(userId)?.close()
    }

    /** یک پیام سیگنالینگ (offer/answer/ICE) از یک peer دیگه رسیده. */
    fun onSignalReceived(fromUserId: String, signal: VoiceSignalPayload) {
        when (signal) {
            is VoiceSignalPayload.Sdp -> handleRemoteSdp(fromUserId, signal)
            is VoiceSignalPayload.IceCandidate -> handleRemoteIceCandidate(fromUserId, signal)
        }
    }

    private fun handleRemoteSdp(fromUserId: String, sdp: VoiceSignalPayload.Sdp) {
        val type = if (sdp.type == "offer") SessionDescription.Type.OFFER else SessionDescription.Type.ANSWER
        val description = SessionDescription(type, sdp.sdp)

        if (sdp.type == "offer") {
            // ما پیشتر عضو بودیم و یک عضو جدید داره برای ما offer می‌فرسته -
            // باید یک PeerConnection تازه (answerer، نه offerer) بسازیم.
            val pc = getOrCreatePeerConnection(fromUserId)
            pc.setRemoteDescription(SimpleSdpObserver(), description)
            pc.createAnswer(
                object : SimpleSdpObserver() {
                    override fun onCreateSuccess(answerSdp: SessionDescription?) {
                        val answer = answerSdp ?: return
                        pc.setLocalDescription(SimpleSdpObserver(), answer)
                        socketManager.voiceSignal(
                            fromUserId,
                            VoiceSignalPayload.Sdp(type = "answer", sdp = answer.description),
                        )
                    }
                },
                MediaConstraints(),
            )
        } else {
            peerConnections[fromUserId]?.setRemoteDescription(SimpleSdpObserver(), description)
        }
    }

    private fun handleRemoteIceCandidate(fromUserId: String, ice: VoiceSignalPayload.IceCandidate) {
        val candidate = IceCandidate(ice.sdpMid, ice.sdpMLineIndex, ice.candidate)
        peerConnections[fromUserId]?.addIceCandidate(candidate)
    }

    /** یک PeerConnection تازه می‌سازه و بلافاصله یک offer به targetUserId می‌فرسته (initiator خودمونیم). */
    private fun createPeerConnectionAndOffer(targetUserId: String) {
        val pc = getOrCreatePeerConnection(targetUserId)
        pc.createOffer(
            object : SimpleSdpObserver() {
                override fun onCreateSuccess(offerSdp: SessionDescription?) {
                    val offer = offerSdp ?: return
                    pc.setLocalDescription(SimpleSdpObserver(), offer)
                    socketManager.voiceSignal(
                        targetUserId,
                        VoiceSignalPayload.Sdp(type = "offer", sdp = offer.description),
                    )
                }
            },
            MediaConstraints(),
        )
    }

    private fun getOrCreatePeerConnection(userId: String): PeerConnection {
        peerConnections[userId]?.let { return it }

        val factory = peerConnectionFactory ?: error("VoiceChatManager.initializeIfNeeded() صدا زده نشده")
        val rtcConfig = PeerConnection.RTCConfiguration(iceServers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
        }

        val pc = factory.createPeerConnection(
            rtcConfig,
            object : SimplePeerConnectionObserver() {
                override fun onIceCandidate(candidate: IceCandidate?) {
                    val c = candidate ?: return
                    socketManager.voiceSignal(
                        userId,
                        VoiceSignalPayload.IceCandidate(
                            sdpMid = c.sdpMid,
                            sdpMLineIndex = c.sdpMLineIndex,
                            candidate = c.sdp,
                        ),
                    )
                }

                override fun onAddStream(stream: MediaStream?) {
                    // صدای remote به‌صورت خودکار توسط WebRTC (از طریق AudioTrack
                    // داخلی‌اش که مستقیم به دستگاه پخش وصله) پخش می‌شه - نیازی به
                    // کد اضافه برای پخش صدا نیست (برخلاف ویدیو که نیاز به
                    // SurfaceViewRenderer داره).
                    Log.d(TAG, "Remote audio stream received from $userId")
                }
            },
        ) ?: error("createPeerConnection شکست خورد")

        localAudioTrack?.let { track ->
            pc.addTrack(track, listOf(LOCAL_STREAM_ID))
        }

        peerConnections[userId] = pc
        return pc
    }

    /** میکروفون محلی رو قطع/وصل می‌کنه (بدون قطع خودِ اتصال‌ها - فقط track رو غیرفعال می‌کنه). */
    fun setMicMuted(muted: Boolean) {
        _isMicMuted.value = muted
        localAudioTrack?.setEnabled(!muted)
    }

    /** همه‌ی اتصالات فعلی رو می‌بنده و میکروفون رو آزاد می‌کنه - موقع voice:leave/window_closed صدا زده می‌شه. */
    fun leaveAll() {
        peerConnections.values.forEach { it.close() }
        peerConnections.clear()

        localAudioTrack?.dispose()
        localAudioTrack = null
        audioSource?.dispose()
        audioSource = null
        _isMicMuted.value = false
    }

    /** آزادسازی کامل منابع WebRTC - موقع نابودی کامل Activity/ViewModel (نه هر بار voice:leave). */
    fun release() {
        leaveAll()
        peerConnectionFactory?.dispose()
        peerConnectionFactory = null
        eglBase?.release()
        eglBase = null
        isInitialized = false
    }

    companion object {
        private const val TAG = "VoiceChatManager"
        private const val LOCAL_AUDIO_TRACK_ID = "hokm-local-audio"
        private const val LOCAL_STREAM_ID = "hokm-local-stream"
    }
}

private fun List<VoiceIceServer>.toWebRtcIceServers(): List<PeerConnection.IceServer> = map { server ->
    val builder = PeerConnection.IceServer.builder(server.urls)
    if (!server.username.isNullOrEmpty()) builder.setUsername(server.username)
    if (!server.credential.isNullOrEmpty()) builder.setPassword(server.credential)
    builder.createIceServer()
}

/** SdpObserver با پیاده‌سازی خالی برای همه‌ی متدها - برای وقتی فقط onCreateSuccess برامون مهمه. */
private open class SimpleSdpObserver : SdpObserver {
    override fun onCreateSuccess(sdp: SessionDescription?) {}
    override fun onSetSuccess() {}
    override fun onCreateFailure(error: String?) {
        Log.w("VoiceChatManager", "SDP create failed: $error")
    }
    override fun onSetFailure(error: String?) {
        Log.w("VoiceChatManager", "SDP set failed: $error")
    }
}

/** PeerConnection.Observer با پیاده‌سازی خالی برای متدهایی که استفاده نمی‌کنیم. */
private open class SimplePeerConnectionObserver : PeerConnection.Observer {
    override fun onSignalingChange(state: PeerConnection.SignalingState?) {}
    override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {}
    override fun onIceConnectionReceivingChange(receiving: Boolean) {}
    override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) {}
    override fun onIceCandidate(candidate: IceCandidate?) {}
    override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) {}
    override fun onAddStream(stream: MediaStream?) {}
    override fun onRemoveStream(stream: MediaStream?) {}
    override fun onDataChannel(channel: org.webrtc.DataChannel?) {}
    override fun onRenegotiationNeeded() {}
    override fun onAddTrack(receiver: org.webrtc.RtpReceiver?, streams: Array<out MediaStream>?) {}
}
