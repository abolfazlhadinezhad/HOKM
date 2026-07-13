package com.hokm.platform.domain

/**
 * نوع صف matchmaking - دقیقاً همون دو مقداری که سرور تو رویدادهای
 * matchmaking:* قبول می‌کنه (هر چیز دیگه‌ای سمت سرور به CASUAL نگاشت می‌شه).
 * برخلاف RoomMode، اینجا PRIVATE عمداً وجود نداره - اتاق‌های خصوصی از
 * صف matchmaking رد نمی‌شن، مستقیم با room:create ساخته می‌شن.
 */
enum class QueueType {
    RANKED,
    CASUAL;

    val raw: String get() = name

    val displayName: String
        get() = when (this) {
            RANKED -> "رنک"
            CASUAL -> "کژوال"
        }
}

/**
 * وضعیت لحظه‌ای صف - خروجی رویداد matchmaking:status (نگاه کن به
 * matchmaking.service.js#getQueueStatus سمت سرور). position/totalQueued
 * ممکنه null باشن (مثلاً بین ack و رسیدن اولین به‌روزرسانی).
 */
data class QueueStatus(
    val queueType: QueueType,
    val waitSeconds: Int,
    val position: Int?,
    val totalQueued: Int?,
)