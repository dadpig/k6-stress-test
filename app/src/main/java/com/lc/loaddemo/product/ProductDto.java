package com.lc.loaddemo.product;

import java.time.OffsetDateTime;

public record ProductDto(
        Long id,
        String name,
        String description,
        long priceCents,
        int stock,
        OffsetDateTime createdAt
) {
}
