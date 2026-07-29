package com.lc.loaddemo.user;

import java.time.OffsetDateTime;

public record UserDto(
        Long id,
        String name,
        String email,
        OffsetDateTime createdAt
) {
}
