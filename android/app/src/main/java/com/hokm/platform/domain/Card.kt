package com.hokm.platform.domain

enum class Suit(val symbol: String, val displayName: String, val faLabel: String) {
    SPADES("\u2660", "Spades", "پیک"),
    HEARTS("\u2665", "Hearts", "دل"),
    DIAMONDS("\u2666", "Diamonds", "خشت"),
    CLUBS("\u2663", "Clubs", "گشنیز"),
}

private val RANK_LABELS_FA = mapOf(
    "2" to "۲", "3" to "۳", "4" to "۴", "5" to "۵", "6" to "۶",
    "7" to "۷", "8" to "۸", "9" to "۹", "10" to "۱۰",
    "J" to "سرباز", "Q" to "بی‌بی", "K" to "شاه", "A" to "آس",
)

// ترتیب از کم‌قدرت به پرقدرت - باید دقیقاً با RANKS بک‌اند یکی باشه
private val RANK_ORDER = listOf("2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A")

data class Card(
    val id: String,
    val suit: Suit,
    val rank: String,
) {
    val displaySuit: String get() = suit.symbol
    val displayRank: String get() = rank
    val displayRankFa: String get() = RANK_LABELS_FA[rank] ?: rank
    val power: Int get() = RANK_ORDER.indexOf(rank)

    companion object {
        fun fromMap(map: Map<*, *>): Card {
            val suitStr = map["suit"] as? String ?: "SPADES"
            val suit = try {
                Suit.valueOf(suitStr)
            } catch (_: Exception) {
                Suit.SPADES
            }
            return Card(
                id = map["id"] as? String ?: "",
                suit = suit,
                rank = map["rank"] as? String ?: "?",
            )
        }
    }
}
