import { socketManager } from '../socket/socketManager';

/**
 * مدیریت لایه‌ی WebRTC ویس‌چت - معادل وب VoiceChatManager.kt سمت اندروید.
 *
 * معماری: mesh کامل (P2P مستقیم بین هر جفت بازیکن)، چون هر room حداکثر ۴نفره‌ست
 * (حداکثر ۶ اتصال هم‌زمان). سرور فقط signaling رو رله می‌کنه (نگاه کن به
 * socketManager.voiceSignal/رویداد 'voice:signal' روی socketBus) - خودِ صدا
 * هرگز از سرور اصلی رد نمی‌شه.
 *
 * این کلاس یک RTCPeerConnection جدا به‌ازای هر userId دیگه‌ی داخل کانال ویس
 * نگه می‌داره (کلید Map = userId). مسئولیت‌هاش دقیقاً مثل نسخه‌ی اندروید:
 *   ۱. گرفتن میکروفون محلی (audio-only - این اپ ویدیو نداره)
 *   ۲. ساخت/بستن RTCPeerConnection برای هر peer، بر اساس voice:peer_joined/peer_left
 *   ۳. رد و بدل SDP offer/answer و ICE candidate از طریق socketManager.voiceSignal
 *   ۴. mute/unmute میکروفون محلی
 *
 * برخلاف اندروید (که صدای remote رو خودکار WebRTC داخلی پخش می‌کنه)، در
 * مرورگر باید خودمون یک تگ <audio> برای هر remote stream بسازیم و srcObject
 * رو ست کنیم تا واقعاً پخش بشه.
 */
export class VoiceChatManager {
  constructor() {
    /** @type {Map<string, RTCPeerConnection>} userId -> RTCPeerConnection */
    this.peerConnections = new Map();
    /** @type {Map<string, HTMLAudioElement>} userId -> عنصر <audio> پخش صدای remote */
    this.remoteAudioEls = new Map();
    this.localStream = null;
    this.iceServers = [];
    this.isMicMuted = false;
  }

  /**
   * میکروفون محلی رو می‌گیره (اگه از قبل گرفته شده، دوباره نمی‌گیره). باید
   * قبل از connectToExistingParticipants صدا زده بشه (چون هر PeerConnection
   * تازه، همون لحظه‌ی ساخت باید track محلی رو اضافه کنه).
   */
  async startLocalAudio() {
    if (this.localStream) return;
    this.localStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.localStream.getAudioTracks().forEach((track) => {
      track.enabled = !this.isMicMuted;
    });
  }

  /** با نتیجه‌ی voiceJoin سرور، برای هر عضو موجود یک اتصال با offer می‌سازه (initiator خودمونیم چون تازه‌واردیم). */
  async connectToExistingParticipants(joinResult) {
    this.iceServers = joinResult.iceServers?.length ? joinResult.iceServers : DEFAULT_ICE_SERVERS;
    for (const participant of joinResult.existingParticipants) {
      await this._createPeerConnectionAndOffer(participant.userId);
    }
  }

  /** یک peer جدید به کانال پیوست (voice:peer_joined) - منتظر offer از خودش می‌مونیم، خودمون offer نمی‌سازیم. */
  onPeerJoined(_userId) {
    // عمداً کاری نمی‌کنیم: initiator همیشه کسی‌ست که تازه voice:join زده -
    // یعنی این عضو جدید، خودش برای ما (که از قبل عضو بودیم) offer می‌فرسته
    // و ما در onSignalReceived بهش answer می‌دیم. اگه اینجا هم offer بسازیم،
    // race دوطرفه (glare) پیش میاد.
  }

  /** یک peer از کانال خارج شد (voice:peer_left) - اتصال مربوطه رو می‌بندیم. */
  onPeerLeft(userId) {
    this.peerConnections.get(userId)?.close();
    this.peerConnections.delete(userId);
    this._removeRemoteAudio(userId);
  }

  /** یک پیام سیگنالینگ (offer/answer/ICE) از یک peer دیگه رسیده. */
  async onSignalReceived(fromUserId, signal) {
    if (signal.type === 'offer' || signal.type === 'answer') {
      await this._handleRemoteSdp(fromUserId, signal);
    } else if (signal.type === 'ice-candidate') {
      await this._handleRemoteIceCandidate(fromUserId, signal);
    }
  }

  async _handleRemoteSdp(fromUserId, sdp) {
    if (sdp.type === 'offer') {
      // ما پیشتر عضو بودیم و یک عضو جدید داره برای ما offer می‌فرسته - باید
      // یک PeerConnection تازه (answerer، نه offerer) بسازیم.
      const pc = this._getOrCreatePeerConnection(fromUserId);
      await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: sdp.sdp }));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socketManager.voiceSignal(fromUserId, { type: 'answer', sdp: answer.sdp });
    } else {
      const pc = this.peerConnections.get(fromUserId);
      await pc?.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: sdp.sdp }));
    }
  }

  async _handleRemoteIceCandidate(fromUserId, ice) {
    const pc = this.peerConnections.get(fromUserId);
    if (!pc) return;
    try {
      await pc.addIceCandidate(
        new RTCIceCandidate({
          sdpMid: ice.sdpMid ?? null,
          sdpMLineIndex: ice.sdpMLineIndex ?? 0,
          candidate: ice.candidate,
        }),
      );
    } catch (e) {
      console.warn('addIceCandidate failed:', e);
    }
  }

  /** یک RTCPeerConnection تازه می‌سازه و بلافاصله یک offer به targetUserId می‌فرسته (initiator خودمونیم). */
  async _createPeerConnectionAndOffer(targetUserId) {
    const pc = this._getOrCreatePeerConnection(targetUserId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socketManager.voiceSignal(targetUserId, { type: 'offer', sdp: offer.sdp });
  }

  _getOrCreatePeerConnection(userId) {
    const existing = this.peerConnections.get(userId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      socketManager.voiceSignal(userId, {
        type: 'ice-candidate',
        sdpMid: event.candidate.sdpMid,
        sdpMLineIndex: event.candidate.sdpMLineIndex,
        candidate: event.candidate.candidate,
      });
    };

    pc.ontrack = (event) => {
      // صدای remote به‌صورت خودکار پخش نمی‌شه (برخلاف اندروید) - باید خودمون
      // یک عنصر <audio> بسازیم و stream رو بهش وصل کنیم.
      this._playRemoteAudio(userId, event.streams[0]);
    };

    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        pc.addTrack(track, this.localStream);
      });
    }

    this.peerConnections.set(userId, pc);
    return pc;
  }

  _playRemoteAudio(userId, stream) {
    let audioEl = this.remoteAudioEls.get(userId);
    if (!audioEl) {
      audioEl = new Audio();
      audioEl.autoplay = true;
      this.remoteAudioEls.set(userId, audioEl);
    }
    audioEl.srcObject = stream;
  }

  _removeRemoteAudio(userId) {
    const audioEl = this.remoteAudioEls.get(userId);
    if (audioEl) {
      audioEl.srcObject = null;
      this.remoteAudioEls.delete(userId);
    }
  }

  /** میکروفون محلی رو قطع/وصل می‌کنه (بدون قطع خودِ اتصال‌ها - فقط track رو غیرفعال می‌کنه). */
  setMicMuted(muted) {
    this.isMicMuted = muted;
    this.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
  }

  /** همه‌ی اتصالات فعلی رو می‌بنده و میکروفون رو آزاد می‌کنه - موقع voice:leave/window closed صدا زده می‌شه. */
  leaveAll() {
    this.peerConnections.forEach((pc) => pc.close());
    this.peerConnections.clear();
    this.remoteAudioEls.forEach((el) => {
      el.srcObject = null;
    });
    this.remoteAudioEls.clear();

    this.localStream?.getTracks().forEach((track) => track.stop());
    this.localStream = null;
    this.isMicMuted = false;
  }
}

const DEFAULT_ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302'] }];

export const voiceChatManager = new VoiceChatManager();
