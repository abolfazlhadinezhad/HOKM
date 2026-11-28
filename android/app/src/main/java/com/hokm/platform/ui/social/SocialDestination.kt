package com.hokm.platform.ui.social

internal sealed class SocialDestination {
    data object Menu : SocialDestination()
    data object Friends : SocialDestination()
    data object Clan : SocialDestination()
    data object Messages : SocialDestination()
    data class DirectChat(
        val userId: String,
        val displayName: String,
        val origin: DirectChatOrigin,
    ) : SocialDestination()
    data class ClanChat(val clanId: String, val clanName: String) : SocialDestination()
}

internal enum class DirectChatOrigin { FRIENDS, MESSAGES }

internal fun SocialDestination.backDestination(): SocialDestination? = when (this) {
    SocialDestination.Menu -> null
    SocialDestination.Friends,
    SocialDestination.Clan,
    SocialDestination.Messages -> SocialDestination.Menu
    is SocialDestination.DirectChat -> when (origin) {
        DirectChatOrigin.FRIENDS -> SocialDestination.Friends
        DirectChatOrigin.MESSAGES -> SocialDestination.Messages
    }
    is SocialDestination.ClanChat -> SocialDestination.Clan
}
