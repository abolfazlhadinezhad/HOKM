package com.hokm.platform.ui.social

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SocialDestinationTest {
    @Test
    fun directChatReturnsToFriendsWhenOpenedFromFriends() {
        val chat = SocialDestination.DirectChat("user-1", "Sara", DirectChatOrigin.FRIENDS)

        assertEquals(SocialDestination.Friends, chat.backDestination())
    }

    @Test
    fun directChatReturnsToMessagesWhenOpenedFromConversationList() {
        val chat = SocialDestination.DirectChat("user-1", "Sara", DirectChatOrigin.MESSAGES)

        assertEquals(SocialDestination.Messages, chat.backDestination())
    }

    @Test
    fun clanChatReturnsToClanAndTopLevelSocialScreensReturnToMenu() {
        assertEquals(SocialDestination.Clan, SocialDestination.ClanChat("clan-1", "Clan").backDestination())
        assertEquals(SocialDestination.Menu, SocialDestination.Friends.backDestination())
        assertEquals(SocialDestination.Menu, SocialDestination.Clan.backDestination())
        assertEquals(SocialDestination.Menu, SocialDestination.Messages.backDestination())
        assertNull(SocialDestination.Menu.backDestination())
    }
}
