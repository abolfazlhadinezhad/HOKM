package com.hokm.platform.domain

data class User(
    val id: String,
    val username: String,
    val phoneNumber: String?,
    val isGuest: Boolean = false,
)
