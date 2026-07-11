package com.hokm.platform.domain

data class GameState(
    val phase: String = "",
    val yourSeat: Int = -1,
    val yourTeam: Int = -1,
    val hand: List<Card> = emptyList(),
    val hokmSuit: String? = null,
    val ledSuit: String? = null,
    val hakemSeat: Int = -1,
    val turnSeat: Int = -1,
    val currentTrick: List<TrickCard> = emptyList(),
    val scoreState: ScoreState? = null,
    val seats: List<SeatView> = emptyList(),
    val roundResult: RoundResult? = null,
    val isMyTurn: Boolean = false,
    val isHakem: Boolean = false,
) {
    /** کارت‌هایی که با توجه به قانون فالوی خال، الان بازی‌شون مجازه. */
    fun playableCardIds(): Set<String> {
        if (ledSuit == null) return hand.map { it.id }.toSet()
        val followable = hand.filter { it.suit.name == ledSuit }
        return if (followable.isNotEmpty()) {
            followable.map { it.id }.toSet()
        } else {
            hand.map { it.id }.toSet()
        }
    }
}

data class TrickCard(
    val seat: Int,
    val card: Card,
)

data class ScoreState(
    val tricksWon: List<Int> = emptyList(),
    val tricksPlayed: Int = 0,
)

data class RoundResult(
    val winningTeam: Int,
    val reason: String? = null,
    val tricksWon: List<Int> = emptyList(),
    val hakemSeat: Int = -1,
    val hokmSuit: String? = null,
)

data class SeatView(
    val seat: Int,
    val username: String? = null,
    val isHakem: Boolean = false,
    val cardCount: Int = 0,
    val isBot: Boolean = false,
)

/**
 * تبدیل payload خام سرور (خروجی getPlayerView در بک‌اند) به مدل GameState.
 * دست بازیکن‌های دیگه فقط به‌صورت { cardCount } میاد، نه لیست کامل کارت — برای جلوگیری از تقلب.
 * @param usernames نگاشت seat -> نام کاربری، معمولاً از roomState گرفته می‌شه چون در game:state نیست.
 */
fun Map<*, *>.toGameState(
    yourSeat: Int,
    usernames: Map<Int, String?> = emptyMap(),
    botSeats: Set<Int> = emptySet(),
): GameState {
    val phase = this["phase"] as? String ?: ""
    val hands = this["hands"] as? Map<*, *>

    val handList = (hands?.get(yourSeat.toString()) as? List<*>)?.mapNotNull { item ->
        (item as? Map<*, *>)?.let { Card.fromMap(it) }
    }?.sortedWith(compareBy({ it.suit.ordinal }, { it.power })) ?: emptyList()

    fun cardCountFor(seat: Int): Int {
        val entry = hands?.get(seat.toString())
        return when (entry) {
            is List<*> -> entry.size
            is Map<*, *> -> (entry["cardCount"] as? Number)?.toInt() ?: 0
            else -> 0
        }
    }

    val currentTrick = (this["currentTrick"] as? List<*>)?.mapNotNull { item ->
        (item as? Map<*, *>)?.let { map ->
            val seat = (map["seat"] as? Number)?.toInt() ?: return@let null
            val cardMap = map["card"] as? Map<*, *> ?: return@let null
            TrickCard(seat = seat, card = Card.fromMap(cardMap))
        }
    } ?: emptyList()

    val scoreMap = this["scoreState"] as? Map<*, *>
    val scoreState = if (scoreMap != null) {
        // سرور tricksWon رو به‌صورت آبجکت { "0": n, "1": n } می‌فرسته (چون توی جاوااسکریپت
        // کلید عددی روی یک object هست، نه یک array واقعی) - نه یک JSON array.
        // قبلاً اینجا با as? List<*> خونده می‌شد که همیشه fail می‌شد و emptyList برمی‌گردوند،
        // در نتیجه تعداد دست‌های برده‌شده توی UI همیشه صفر-صفر می‌موند.
        val tricksWonRaw = scoreMap["tricksWon"]
        val tricksWon = when (tricksWonRaw) {
            is List<*> -> tricksWonRaw.mapNotNull { (it as? Number)?.toInt() }
            is Map<*, *> -> {
                val maxTeamIndex = tricksWonRaw.keys.mapNotNull { (it as? String)?.toIntOrNull() }.maxOrNull() ?: -1
                (0..maxTeamIndex).map { team -> (tricksWonRaw[team.toString()] as? Number)?.toInt() ?: 0 }
            }
            else -> emptyList()
        }
        val tricksPlayed = (scoreMap["tricksPlayed"] as? Number)?.toInt() ?: 0
        ScoreState(tricksWon = tricksWon, tricksPlayed = tricksPlayed)
    } else null

    val roundResultMap = this["roundResult"] as? Map<*, *>
    val roundResult = if (roundResultMap != null) {
        // همون مشکل tricksWon اینجا هم هست چون سرور مستقیماً scoreState.tricksWon رو کپی می‌کنه.
        val rrTricksWonRaw = roundResultMap["tricksWon"]
        val rrTricksWon = when (rrTricksWonRaw) {
            is List<*> -> rrTricksWonRaw.mapNotNull { (it as? Number)?.toInt() }
            is Map<*, *> -> {
                val maxTeamIndex = rrTricksWonRaw.keys.mapNotNull { (it as? String)?.toIntOrNull() }.maxOrNull() ?: -1
                (0..maxTeamIndex).map { team -> (rrTricksWonRaw[team.toString()] as? Number)?.toInt() ?: 0 }
            }
            else -> emptyList()
        }
        RoundResult(
            winningTeam = (roundResultMap["winningTeam"] as? Number)?.toInt() ?: -1,
            reason = roundResultMap["reason"] as? String,
            tricksWon = rrTricksWon,
            hakemSeat = (roundResultMap["hakemSeat"] as? Number)?.toInt() ?: -1,
            hokmSuit = roundResultMap["hokmSuit"] as? String,
        )
    } else null

    val hokmSuit = this["hokmSuit"] as? String
    val ledSuit = this["ledSuit"] as? String
    val hakemSeat = (this["hakemSeat"] as? Number)?.toInt() ?: -1
    val turnSeat = (this["turnSeat"] as? Number)?.toInt() ?: -1
    val yourTeam = (this["yourTeam"] as? Number)?.toInt() ?: (if (yourSeat >= 0) yourSeat % 2 else -1)

    val seats = (0 until 4).map { i ->
        SeatView(
            seat = i,
            username = usernames[i],
            isHakem = i == hakemSeat,
            cardCount = if (i == yourSeat) handList.size else cardCountFor(i),
            isBot = botSeats.contains(i),
        )
    }

    return GameState(
        phase = phase,
        yourSeat = yourSeat,
        yourTeam = yourTeam,
        hand = handList,
        hokmSuit = hokmSuit,
        ledSuit = ledSuit,
        hakemSeat = hakemSeat,
        turnSeat = turnSeat,
        currentTrick = currentTrick,
        scoreState = scoreState,
        seats = seats,
        roundResult = roundResult,
        isMyTurn = turnSeat == yourSeat && phase == "PLAYING",
        isHakem = yourSeat == hakemSeat,
    )
}