package com.hokm.platform.domain

// ترتیب نمایش خال‌ها توی دست بازیکن - مثل اپ مرجع (سلطان حکم): دل، پیک، خشت، گشنیز
// (قرمز-مشکی-قرمز-مشکی که تفکیک بصری گروه‌های کارت رو راحت‌تر می‌کنه). این با
// ترتیب اعلان enum Suit فرق داره، بنابراین جدا نگه‌داشته شده نه که Suit.ordinal عوض بشه
// (چون ordinal جاهای دیگه‌ای مثل انتخاب خال حکم هم استفاده می‌شه).
private val HAND_SUIT_ORDER = listOf(Suit.HEARTS, Suit.SPADES, Suit.DIAMONDS, Suit.CLUBS)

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
    // اطلاعات سطح «بازی» (match) - جمع ست‌های برده‌شده و شماره‌ی دور جاری.
    // یک «دور» با ROUND_OVER تموم می‌شه ولی بازی ادامه داره تا یک تیم به
    // SETS_TO_WIN_MATCH (۷) ست برسه.
    val setsWon: List<Int> = emptyList(),
    val roundNumber: Int = 1,
    val matchPhase: String = "IN_PROGRESS",
) {
    /** کارت‌هایی که با توجه به قانون فالوی خال، الان بازی‌شون مجازه. */
    fun playableCardIds(): Set<String> {
        // در فاز HOKM_SELECTION، بازیکن ۵ کارت اولش رو می‌بینه ولی هنوز بازی
        // (PLAYING) شروع نشده - این کارت‌ها فقط باید نمایش داده بشن، نه
        // قابل‌کلیک؛ وگرنه چون ledSuit هم هنوز null هست، پایین‌تر همه‌شون
        // اشتباهاً «قابل‌بازی» علامت می‌خوردن.
        if (phase != "PLAYING") return emptySet()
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
 * خروجی رویداد game:match_over - وقتی یک تیم به ۷ ست برسه و کل بازی تموم بشه.
 * rankChanges فقط برای بازی‌های RANKED پر می‌شه؛ برای CASUAL/AI همیشه null هست
 * (سرور به‌ازای این حالت‌ها اصلاً امتیازی محاسبه نمی‌کنه). coinRewards برای
 * همه‌ی mode ها پر می‌شه (ربات‌ها و بازیکن رهاکننده‌ی بازی توش نیستن).
 */
data class MatchResult(
    val winningTeam: Int,
    val setsWon: List<Int> = emptyList(),
    val rankChanges: List<RankChange>? = null,
    val coinRewards: List<CoinReward> = emptyList(),
)

/**
 * فیلد اضافه‌ی مخصوص tutorial:state (فاز ۱۵) - بقیه‌ی فیلدهای این پیام
 * دقیقاً همون ساختار GameState بازی واقعیه (نگاه کن به toTutorialGameState پایین).
 */
data class TutorialInfo(
    val stepName: String? = null,
    val message: String = "",
    val isWaitingForUser: Boolean = false,
    val finished: Boolean = false,
)

/** GameState + فیلد tutorial - خروجی toTutorialGameState برای صفحه‌ی آموزش. */
data class TutorialGameState(
    val base: GameState = GameState(),
    val tutorial: TutorialInfo = TutorialInfo(),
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
    }?.sortedWith(compareBy({ HAND_SUIT_ORDER.indexOf(it.suit) }, { it.power })) ?: emptyList()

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

    // setsWon هم مثل tricksWon سمت سرور به‌صورت آبجکت { "0": n, "1": n } میاد
    // (نه یک JSON array واقعی)، همون منطق parsing رو اینجا هم تکرار می‌کنیم.
    val setsWonRaw = this["setsWon"]
    val setsWon = when (setsWonRaw) {
        is List<*> -> setsWonRaw.mapNotNull { (it as? Number)?.toInt() }
        is Map<*, *> -> {
            val maxTeamIndex = setsWonRaw.keys.mapNotNull { (it as? String)?.toIntOrNull() }.maxOrNull() ?: -1
            (0..maxTeamIndex).map { team -> (setsWonRaw[team.toString()] as? Number)?.toInt() ?: 0 }
        }
        else -> emptyList()
    }
    val roundNumber = (this["roundNumber"] as? Number)?.toInt() ?: 1
    val matchPhase = this["matchPhase"] as? String ?: "IN_PROGRESS"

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
        setsWon = setsWon,
        roundNumber = roundNumber,
        matchPhase = matchPhase,
    )
}

/**
 * تبدیل payload خام tutorial:state به TutorialGameState. طبق قرارداد فاز ۱۵
 * (نگاه کن به phase15-frontend-guide.md)، بقیه‌ی فیلدهای این پیام دقیقاً همون
 * ساختار game:state بازی واقعیه - پس همون toGameState بالا رو با yourSeat=0
 * (کاربر همیشه seat 0 در آموزش) و بدون usernames/botSeats واقعی صدا می‌زنیم،
 * و فقط فیلد tutorial رو جدا اضافه می‌کنیم.
 */
fun Map<*, *>.toTutorialGameState(): TutorialGameState {
    val base = toGameState(yourSeat = 0, usernames = emptyMap(), botSeats = emptySet())
    val tutorialMap = this["tutorial"] as? Map<*, *>
    val tutorial = TutorialInfo(
        stepName = tutorialMap?.get("stepName") as? String,
        message = tutorialMap?.get("message") as? String ?: "",
        isWaitingForUser = tutorialMap?.get("isWaitingForUser") as? Boolean ?: false,
        finished = tutorialMap?.get("finished") as? Boolean ?: false,
    )
    return TutorialGameState(base = base, tutorial = tutorial)
}