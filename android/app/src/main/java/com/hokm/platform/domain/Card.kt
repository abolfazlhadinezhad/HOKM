package com.hokm.platform.domain

enum class Suit(val symbol: String, val displayName: String) {
    SPADES("\u2660", "Spades"),
    HEARTS("\u2665", "Hearts"),
    DIAMONDS("\u2666", "Diamonds"),
    CLUBS("\u2663", "Clubs"),
}

data class Card(
    val id: String,
    val suit: Suit,
    val rank: String,
) {
    val displaySuit: String get() = suit.symbol
    val displayRank: String get() = rank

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
