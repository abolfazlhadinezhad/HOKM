package com.hokm.platform.domain

data class GameState(
    val phase: String = "",
    val yourSeat: Int = -1,
    val hand: List<Card> = emptyList(),
    val hokmSuit: String? = null,
    val hakemSeat: Int = -1,
    val turnSeat: Int = -1,
    val currentTrick: List<TrickCard> = emptyList(),
    val scoreState: ScoreState? = null,
    val seats: List<SeatView> = emptyList(),
    val isMyTurn: Boolean = false,
    val isHakem: Boolean = false,
)

data class TrickCard(
    val seat: Int,
    val card: Card,
)

data class ScoreState(
    val tricksWon: List<Int> = emptyList(),
    val tricksPlayed: Int = 0,
)

data class SeatView(
    val seat: Int,
    val username: String?,
    val isHakem: Boolean = false,
)

fun Map<*, *>.toGameState(yourSeat: Int): GameState {
    val phase = this["phase"] as? String ?: ""
    val hands = this["hands"] as? Map<*, *>
    val handList = (hands?.get(yourSeat.toString()) as? List<*>)?.mapNotNull { item ->
        (item as? Map<*, *>)?.let { Card.fromMap(it) }
    } ?: emptyList()

    val currentTrick = (this["currentTrick"] as? List<*>)?.mapNotNull { item ->
        (item as? Map<*, *>)?.let { map ->
            val seat = (map["seat"] as? Number)?.toInt() ?: return@let null
            val cardMap = map["card"] as? Map<*, *> ?: return@let null
            TrickCard(seat = seat, card = Card.fromMap(cardMap))
        }
    } ?: emptyList()

    val scoreMap = this["scoreState"] as? Map<*, *>
    val scoreState = if (scoreMap != null) {
        val tricksWon = (scoreMap["tricksWon"] as? List<*>)?.mapNotNull { (it as? Number)?.toInt() } ?: emptyList()
        val tricksPlayed = (scoreMap["tricksPlayed"] as? Number)?.toInt() ?: 0
        ScoreState(tricksWon = tricksWon, tricksPlayed = tricksPlayed)
    } else null

    val hokmSuit = this["hokmSuit"] as? String
    val hakemSeat = (this["hakemSeat"] as? Number)?.toInt() ?: -1
    val turnSeat = (this["turnSeat"] as? Number)?.toInt() ?: -1

    // Build seat views
    val seats = (0 until 4).map { i ->
        SeatView(
            seat = i,
            username = null, // Will be filled by room state
            isHakem = i == hakemSeat,
        )
    }

    return GameState(
        phase = phase,
        yourSeat = yourSeat,
        hand = handList,
        hokmSuit = hokmSuit,
        hakemSeat = hakemSeat,
        turnSeat = turnSeat,
        currentTrick = currentTrick,
        scoreState = scoreState,
        seats = seats,
        isMyTurn = turnSeat == yourSeat && phase == "PLAYING",
        isHakem = yourSeat == hakemSeat,
    )
}
